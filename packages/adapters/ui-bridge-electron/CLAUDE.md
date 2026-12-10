# @ss-link/adapter-ui-bridge-electron

Puerto `UiBridge` sobre un único `MessagePort` (capa `adapter`): cada plugin tiene su canal identificado por su id (mensajes `{ t: 'plugin', id, msg }`). Vale para Electron, para el navegador y para `node:worker_threads` (`PortLike`).
