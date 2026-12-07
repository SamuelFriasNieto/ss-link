# @ss-link/adapter-storage-fs

Puerto `Storage` en una carpeta del disco (capa `adapter`). Claves = rutas relativas (`saves/juego.sav`); ninguna puede salir de la carpeta raíz. Escritura atómica (temporal + renombrar) para no dejar nunca una partida a medias.
