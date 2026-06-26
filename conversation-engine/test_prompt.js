'use strict';
const axios = require('axios');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = 'qwen2.5:3b';

async function test(text) {
  const prompt = `[Task] Extract slots (location, name) from the message. Output ONLY JSON.
JSON format: {"location": "street or sector or landmark or house number or null", "name": "person's name or null"}

Examples:
Input: "Hi, I want to complain about the garbage. It hasn't been picked up from Sector 4 for the last four days."
Output: {"location": "Sector 4", "name": null}

Input: "It's near the main park, house number 45. The bins are completely overflowing, and the smell is terrible!"
Output: {"location": "near the main park, house number 45", "name": null}

Input: "My name is Rahul."
Output: {"location": null, "name": "Rahul"}

Input: "Area is Vasant Vihar, pin code 411005. Ek main water pipe phat gaya..."
Output: {"location": "Vasant Vihar, pin code 411005", "name": null}

Input: "${text}"
Output:`;

  try {
    const start = Date.now();
    const resp = await axios.post(`${OLLAMA_URL}/api/generate`, {
      model: MODEL,
      prompt: prompt,
      stream: false,
      format: 'json',
      options: {
        temperature: 0.0,
        num_predict: 50
      }
    });
    const time = Date.now() - start;
    console.log(`Input: "${text}"`);
    console.log(`Latency: ${time}ms`);
    console.log(`Response: ${resp.data.response.trim()}\n`);
  } catch (err) {
    console.error(err.message);
  }
}

async function run() {
  await test("Hi, I want to complain about the garbage. It hasn't been picked up from Sector 4 for the last four days.");
  await test("It's near the main park, house number 45. The bins are completely overflowing, and the smell is terrible!");
  await test("Hello, mere area mein kal raat se water supply band hai. We have no drinking water left.");
  await test("Area is Vasant Vihar, pin code 411005. Ek main water pipe phat gaya hai building ke bahar, aur pani waste ho raha hai continuously.");
}

run();
