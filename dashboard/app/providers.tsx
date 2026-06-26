'use client';

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SocketProvider } from '@/lib/socket';

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  }));

  const socketUri = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

  return (
    <QueryClientProvider client={queryClient}>
      <SocketProvider uri={socketUri}>
        {children}
      </SocketProvider>
    </QueryClientProvider>
  );
}
