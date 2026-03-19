// ╔══════════════════════════════════════════════════════════════════╗
// ║              DASHBOARD — CONFIGURAÇÕES (EXEMPLO)                 ║
// ║   Copie este arquivo para config.js e preencha com seus dados    ║
// ╚══════════════════════════════════════════════════════════════════╝
//
//   cp config.example.js config.js

module.exports = {

  server: {
    port: 3001,
  },

  weather: {
    latitude:  -23.5505,        // latitude da sua cidade
    longitude: -46.6333,        // longitude da sua cidade
    city_name: 'São Paulo',     // nome exibido no painel
  },

  calendar: {
    ical_urls: [
      // Google Calendar → Configurações → sua agenda
      // → "Endereço secreto no formato iCal" → cole aqui
      'https://calendar.google.com/calendar/ical/SEU_EMAIL%40gmail.com/private-HASH/basic.ics',
    ],
    days_ahead: 30,
    max_events: 60,
  },

  currency: {
    base:  'BRL',
    pairs: ['USD', 'EUR'],
  },

  refresh: {
    weather:  30,
    calendar: 10,
    currency: 15,
  },

};
