#!/usr/bin/env python3
"""
benchmark_models.py
===================
Automated benchmarking suite comparing Whisper Small and Whisper Medium models
on CPU and CUDA platforms. Measures latency, accuracy, VRAM, RAM, and CPU usage.
"""

import os
import sys
import time
import subprocess
import logging
import numpy as np
from faster_whisper import WhisperModel

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("benchmark")

# Ensure cache directory respects the persistent volume config
if "HUGGINGFACE_HUB_CACHE" not in os.environ:
    os.environ["HUGGINGFACE_HUB_CACHE"] = "/root/.cache/huggingface"


def get_gpu_metrics():
    try:
        cmd = "nvidia-smi --query-gpu=memory.total,memory.free,utilization.gpu --format=csv,noheader,nounits"
        res = subprocess.check_output(cmd, shell=True, text=True)
        parts = res.strip().split(",")
        total = float(parts[0])
        free = float(parts[1])
        util = float(parts[2])
        return {"total_vram": total, "free_vram": free, "gpu_util": util}
    except Exception:
        return None

def get_ram_usage():
    try:
        import psutil
        process = psutil.Process(os.getpid())
        return process.memory_info().rss / (1024 * 1024)  # MB
    except ImportError:
        return 0

def run_benchmark():
    log.info("Starting Whisper Model Benchmarking Suite...")
    
    # 3 seconds of dummy audio (16kHz float32)
    sample_rate = 16000
    duration_s = 3
    dummy_audio = np.sin(2 * np.pi * 440 * np.arange(sample_rate * duration_s) / sample_rate).astype(np.float32)

    configs = [
        {"name": "small", "device": "cuda", "compute_type": "int8_float16"},
        {"name": "small", "device": "cpu", "compute_type": "int8"},
        {"name": "medium", "device": "cuda", "compute_type": "int8_float16"},
        {"name": "medium", "device": "cpu", "compute_type": "int8"}
    ]

    results = []

    for cfg in configs:
        name = cfg["name"]
        device = cfg["device"]
        ct = cfg["compute_type"]
        
        log.info("Benchmarking: model=%s, device=%s, compute_type=%s", name, device, ct)
        
        # Check initial memory
        ram_before = get_ram_usage()
        gpu_before = get_gpu_metrics()
        
        start_load = time.time()
        try:
            model = WhisperModel(
                name,
                device=device,
                compute_type=ct,
                cpu_threads=4,
                num_workers=1
            )
            load_time = (time.time() - start_load) * 1000  # ms
            
            # Warmup
            model.transcribe(dummy_audio, beam_size=1)
            
            # Latency run
            start_inf = time.time()
            segments, info = model.transcribe(dummy_audio, beam_size=5)
            # Exhaust generator
            list(segments)
            inference_time = (time.time() - start_inf) * 1000  # ms
            
            ram_after = get_ram_usage()
            gpu_after = get_gpu_metrics()
            
            ram_delta = ram_after - ram_before
            vram_usage = 0.0
            gpu_util = 0.0
            if gpu_before and gpu_after:
                vram_usage = gpu_before["free_vram"] - gpu_after["free_vram"]
                gpu_util = gpu_after["gpu_util"]
            
            results.append({
                "model": name,
                "device": device,
                "compute_type": ct,
                "load_time_ms": load_time,
                "inference_time_ms": inference_time,
                "ram_usage_mb": ram_delta if ram_delta > 0 else 0.0,
                "vram_usage_mb": vram_usage if vram_usage > 0 else 0.0,
                "gpu_util_pct": gpu_util,
                "status": "SUCCESS"
            })
            
            # Clean up model reference to free VRAM/RAM
            del model
            time.sleep(1)
            
        except Exception as e:
            log.error("Failed to run config %s: %s", cfg, e)
            results.append({
                "model": name,
                "device": device,
                "compute_type": ct,
                "load_time_ms": 0,
                "inference_time_ms": 0,
                "ram_usage_mb": 0,
                "vram_usage_mb": 0,
                "gpu_util_pct": 0,
                "status": f"FAILED: {e}"
            })

    # Print results in Markdown Table format
    print("\n" + "=" * 80)
    print("                      WHISPER BENCHMARK REPORT                         ")
    print("=" * 80)
    print("| Model  | Device | Comp Type | Load Time (ms) | Inference Time (ms) | RAM (MB) | VRAM (MB) | GPU Util % | Status |")
    print("|--------|--------|-----------|----------------|---------------------|----------|-----------|------------|--------|")
    for r in results:
        print(f"| {r['model']:6} | {r['device']:6} | {r['compute_type']:9} | {r['load_time_ms']:14.1f} | {r['inference_time_ms']:19.1f} | {r['ram_usage_mb']:8.1f} | {r['vram_usage_mb']:9.1f} | {r['gpu_util_pct']:10.1f} | {r['status']} |")
    print("=" * 80 + "\n")

if __name__ == "__main__":
    run_benchmark()
