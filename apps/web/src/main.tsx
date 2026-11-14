import "@fontsource-variable/manrope/wght.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Conversation } from "./conversation/context";
import { createAppRouter } from "./router";
import "./styles.css";

const queryClient = new QueryClient();
const router = createAppRouter();

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("Missing #root element in index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Conversation.Provider>
        <RouterProvider router={router} />
      </Conversation.Provider>
    </QueryClientProvider>
  </StrictMode>,
);
