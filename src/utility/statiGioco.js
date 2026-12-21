// Stati individuali di ciascun giocatore al tavolo (conserva tutti gli stati della logica base)
export const STATO_GIOCO = {
    ATTESA_PROSSIMA_MANO: 'ATTESA_PROSSIMA_MANO',
    IN_CORSO: 'IN_CORSO',
    STAI: 'STAI',
    PLAYER_SBALLATO: 'PLAYER_SBALLATO',
    DEALER_SBALLATO: 'DEALER_SBALLATO',
    VITTORIA: 'VITTORIA',
    SCONFITTA: 'SCONFITTA',
    PAREGGIO: 'PAREGGIO',
    BLACKJACK: 'BLACKJACK'
};

// Fasi generali della stanza/tavolo multiplayer condiviso
export const FASE_TAVOLO = {
    ATTESA_GIOCATORI: 'ATTESA_GIOCATORI',
    IN_GIOCO: 'IN_GIOCO',
    TURNO_BANCO: 'TURNO_BANCO',
    FINE_MANO: 'FINE_MANO'
};

// Messaggi descrittivi per gli esiti finali della mano di ogni giocatore
export const messaggiEsito = {
    [STATO_GIOCO.PLAYER_SBALLATO]: "Hai sballato! Vince il banco.",
    [STATO_GIOCO.DEALER_SBALLATO]: "Il banco ha sballato! Hai vinto!",
    [STATO_GIOCO.VITTORIA]: "Complimenti, hai vinto!",
    [STATO_GIOCO.SCONFITTA]: "Ha vinto il banco!",
    [STATO_GIOCO.PAREGGIO]: "Pareggio (Push)!",
    [STATO_GIOCO.BLACKJACK]: "Black Jack!! HAI VINTO!!!"
};

// Etichette compatte per gli stati intermedi mostrati sulla singola postazione
export const etichetteStato = {
    [STATO_GIOCO.ATTESA_PROSSIMA_MANO]: "In attesa della prossima mano",
    [STATO_GIOCO.IN_CORSO]: "In gioco",
    [STATO_GIOCO.STAI]: "Stai"
};