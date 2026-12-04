import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/700.css";
import "@fontsource/cairo/900.css";
import "@fontsource/tajawal/400.css";
import "@fontsource/tajawal/700.css";
import "@fontsource/tajawal/900.css";
import "@fontsource/almarai/400.css";
import "@fontsource/almarai/700.css";
import "@fontsource/almarai/800.css";
import "@fontsource/noto-kufi-arabic/400.css";
import "@fontsource/noto-kufi-arabic/700.css";
import "@fontsource/noto-kufi-arabic/900.css";
import "./styles.css";
import App from "./App";
import RenderView from "./RenderView";

const isRender = new URLSearchParams(location.search).has("render");

createRoot(document.getElementById("root")!).render(
  isRender ? <RenderView /> : <StrictMode><App /></StrictMode>,
);
