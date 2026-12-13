/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface FriendsOnMapMsg {
  /** Nombres de los amigos que se ven ahora en el juego. Los escriben ellos: siempre como texto. */
  seen: string[];
  /** Por qué en este juego no se puede ver a los demás, o null si se puede. */
  reason: string | null;
}

/**
 * Lo que la interfaz pide a la lógica: si hay que enseñar a los amigos. La manda también al montarse, y la lógica
 * contesta con su estado. Hasta entonces no se enseña a nadie: quien lo tiene apagado no debe verlos ni un momento.
 */
export interface FriendsOnMapRequest {
  enabled: boolean;
}
