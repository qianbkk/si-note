declare module 'electron' {
  export const app: {
    quit: () => void;
    getPath: (name: string) => string;
    on: (event: string, callback: () => void) => void;
  };

  export class BrowserWindow {
    constructor(options?: any);
    static getAllWindows(): BrowserWindow[];
    loadURL(url: string): void;
    on(event: string, callback: () => void) : void;
    webContents: {
      openDevTools(): void;
      send(channel: string, ...args: any[]): void;
    };
  }

  export type MenuItemConstructorOptions = {
    label?: string;
    submenu?: MenuItemConstructorOptions[];
    click?: () => void;
    accelerator?: string;
    type?: string;
    role?: string;
  };

  export const Menu: {
    buildFromTemplate: (template: MenuItemConstructorOptions[]) => void;
    setApplicationMenu: (menu: any) => void;
  };

  export const ipcMain: {
    handle: (channel: string, callback: (...args: any[]) => any) => void;
    on: (channel: string, callback: (...args: any[]) => void) => void;
  };

  export const dialog: {
    showSaveDialog: (window: any, options: any) => Promise<any>;
  };

  export const shell: {
    openExternal: (url: string) => void;
  };

  export const contextBridge: {
    exposeInMainWorld: (apiName: string, api: any) => void;
  };

  export const ipcRenderer: {
    invoke: (channel: string, ...args: any[]) => Promise<any>;
    on: (channel: string, callback: (...args: any[]) => void) => void;
  };
}
