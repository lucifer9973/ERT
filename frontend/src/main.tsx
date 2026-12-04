import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";

import "./index.css";

import App from "@/App";
import { NetworkSimProvider } from "@/lib/offline";
import { queryClient } from "@/lib/queryClient";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <NetworkSimProvider>
        <BrowserRouter>
          <App />
          <Toaster richColors position="top-right" theme="light" closeButton />
        </BrowserRouter>
      </NetworkSimProvider>
    </QueryClientProvider>
  </StrictMode>,
);
