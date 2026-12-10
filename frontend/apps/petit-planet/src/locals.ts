export const locals = [
  { key: 'local3', birthday: [5, 1], place: 'shop' },
  { key: 'local5', birthday: [2, 14] },
  { key: 'local7', birthday: [12, 8], place: 'museum' },
  { key: 'local16', birthday: [4, 1] },
  { key: 'local1007', birthday: [2, 19] },
] as const

export const localId = (key: string) => 'neighbor-' + key
export const localById = new Map(locals.map(local => [localId(local.key), local]))
