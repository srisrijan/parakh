import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { ToastProvider } from "./components/ui/toast";
import { TransportProvider } from "./providers/transport";
import "./styles/globals.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 10_000 } },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <TransportProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </TransportProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
