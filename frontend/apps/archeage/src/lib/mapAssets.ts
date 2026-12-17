import type { MapAssets } from '@gamemap/map-engine-gl'
import { iconUrl, resourceUrl } from './data'

export const archeageMapAssets: MapAssets = {
 tileUrl: (map, x, y, level = 0) => resourceUrl(`tiles/${map.id}/${level}/${x}_${y}.webp`),
 markerIconUrl: icon => icon ? iconUrl(icon) : '',
}
