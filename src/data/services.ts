import type { KnownService, CategoryId } from '../types';

export const CATEGORIES: { id: CategoryId; label: string; color: string }[] = [
  { id: 'streaming', label: 'Streaming & Video', color: '#ff2e7e' },
  { id: 'musik', label: 'Musik & Hörbücher', color: '#8b5cf6' },
  { id: 'software', label: 'Software & Cloud', color: '#3b82f6' },
  { id: 'gaming', label: 'Gaming', color: '#14b8a6' },
  { id: 'sport', label: 'Sport & Fitness', color: '#84cc16' },
  { id: 'telekom', label: 'Handy & Internet', color: '#f59e0b' },
  { id: 'lesen', label: 'Nachrichten & Lesen', color: '#f97316' },
  { id: 'versicherung', label: 'Versicherungen', color: '#06b6d4' },
  { id: 'sonstiges', label: 'Sonstiges', color: '#94a3b8' },
];

// Approximate current prices in Germany (standard/typical tier).
export const KNOWN_SERVICES: KnownService[] = [
  // Streaming & Video
  { name: 'Netflix', category: 'streaming', amount: 13.99, cycle: 'month' },
  { name: 'Disney+', category: 'streaming', amount: 9.99, cycle: 'month' },
  { name: 'Amazon Prime', category: 'streaming', amount: 8.99, cycle: 'month' },
  { name: 'WOW', category: 'streaming', amount: 9.99, cycle: 'month' },
  { name: 'DAZN', category: 'streaming', amount: 34.99, cycle: 'month' },
  { name: 'Sky', category: 'streaming', amount: 25, cycle: 'month' },
  { name: 'Paramount+', category: 'streaming', amount: 7.99, cycle: 'month' },
  { name: 'Crunchyroll', category: 'streaming', amount: 6.99, cycle: 'month' },
  { name: 'YouTube Premium', category: 'streaming', amount: 12.99, cycle: 'month' },
  { name: 'Rundfunkbeitrag', category: 'sonstiges', amount: 55.08, cycle: 'quarter' },

  // Musik & Hörbücher
  { name: 'Spotify Premium', category: 'musik', amount: 11.99, cycle: 'month' },
  { name: 'Apple Music', category: 'musik', amount: 10.99, cycle: 'month' },
  { name: 'Audible', category: 'musik', amount: 9.95, cycle: 'month' },
  { name: 'Deezer', category: 'musik', amount: 11.99, cycle: 'month' },

  // Software & Cloud
  { name: 'Apple iCloud+', category: 'software', amount: 2.99, cycle: 'month' },
  { name: 'Google One', category: 'software', amount: 1.99, cycle: 'month' },
  { name: 'Microsoft 365', category: 'software', amount: 99, cycle: 'year' },
  { name: 'Adobe Creative Cloud', category: 'software', amount: 66.45, cycle: 'month' },
  { name: 'Dropbox', category: 'software', amount: 11.99, cycle: 'month' },
  { name: 'ChatGPT Plus', category: 'software', amount: 23, cycle: 'month' },

  // Gaming
  { name: 'PlayStation Plus', category: 'gaming', amount: 79.99, cycle: 'year' },
  { name: 'Xbox Game Pass', category: 'gaming', amount: 14.99, cycle: 'month' },
  { name: 'Nintendo Switch Online', category: 'gaming', amount: 19.99, cycle: 'year' },

  // Sport & Fitness
  { name: 'Fitnessstudio', category: 'sport', amount: 29.99, cycle: 'month' },
  { name: 'Urban Sports Club', category: 'sport', amount: 69, cycle: 'month' },

  // Handy & Internet
  { name: 'Handyvertrag', category: 'telekom', amount: 20, cycle: 'month' },
  { name: 'Internet/DSL', category: 'telekom', amount: 39.99, cycle: 'month' },

  // Nachrichten & Lesen
  { name: 'Spiegel+', category: 'lesen', amount: 19.99, cycle: 'month' },
  { name: 'Zeitung digital', category: 'lesen', amount: 14.99, cycle: 'month' },
  { name: 'Kindle Unlimited', category: 'lesen', amount: 11.99, cycle: 'month' },

  // Versicherungen
  { name: 'Haftpflichtversicherung', category: 'versicherung', amount: 60, cycle: 'year' },
  { name: 'Hausratversicherung', category: 'versicherung', amount: 90, cycle: 'year' },
];

export function categoryOf(id: CategoryId): { id: CategoryId; label: string; color: string } {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}
