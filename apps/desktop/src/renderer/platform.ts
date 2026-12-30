/** ¿Es un Mac? En la ventana no hay `process`: lo dice Chromium. */
export const isMac = (): boolean => navigator.platform.startsWith('Mac');
