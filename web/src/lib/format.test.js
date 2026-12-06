import { describe, it, expect } from 'vitest'
import { fmtNum, fmtTemp, fmtVib, fmtDuration, toIsoUtc, fmtUtc } from './format.js'
import { statusMeta, STATUS } from './status.js'

describe('format', () => {
  it('formate les nombres avec virgule et unités', () => {
    expect(fmtNum(45.2)).toBe('45,2')
    expect(fmtTemp(75)).toBe('75,0 °C')
    expect(fmtVib(0.1)).toBe('0,10 g')
  })
  it('affiche un tiret pour les valeurs absentes ou non finies', () => {
    expect(fmtNum(null)).toBe('—')
    expect(fmtNum(NaN)).toBe('—')
    expect(fmtTemp(undefined)).toBe('—')
    expect(fmtVib(Infinity)).toBe('—')
  })
  it('formate les durées', () => {
    expect(fmtDuration(2.1)).toBe('2 s')
    expect(fmtDuration(94)).toBe('1 min 34 s')
    expect(fmtDuration(3900)).toBe('1 h 05 min')
    expect(fmtDuration(-1)).toBe('—')
  })
  it('convertit une date locale en ISO UTC sans millisecondes', () => {
    expect(toIsoUtc('2026-12-06T10:00')).toMatch(/^2026-12-06T\d\d:00:00Z$/)
    expect(toIsoUtc('')).toBeUndefined()
  })
  it('affiche l’UTC', () => {
    expect(fmtUtc('2026-12-06T12:50:48Z')).toBe('2026-12-06 12:50:48 UTC')
  })
})

describe('status', () => {
  it('offline n’a pas les mêmes couleur/libellé que normal', () => {
    expect(statusMeta('offline').label).toBe('Hors ligne')
    expect(statusMeta('offline').color).not.toBe(STATUS.normal.color)
  })
  it('un état inconnu n’est jamais présenté comme normal', () => {
    expect(statusMeta('???').label).toBe('Inconnu')
  })
})
