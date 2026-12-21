import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("poe2pc", {
  onItem: (cb: (text: string) => void) => ipcRenderer.on("item", (_e, text: string) => cb(text)),
  onPrice: (cb: (result: unknown) => void) => ipcRenderer.on("price", (_e, result: unknown) => cb(result)),
  searchTrade: (req: unknown) => ipcRenderer.invoke("trade:search", req),
  openUrl: (url: string) => ipcRenderer.send("open-url", url),
  close: () => ipcRenderer.send("overlay:close"),
});
