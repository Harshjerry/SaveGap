import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { voiceProxy } from "./voiceProxy.js";

function installVoice(server) {
  server.middlewares.use(voiceProxy);
}

export default defineConfig({
  plugins: [react(), {
    name: "savegap-voice",
    configureServer: installVoice,
    configurePreviewServer: installVoice,
  }],
});
