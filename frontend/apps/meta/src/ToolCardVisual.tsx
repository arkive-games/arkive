import type { CSSProperties } from 'react'
import { IconTool, type Icon } from '@tabler/icons-react'
import gmzzScoreBanner from '../../gmzz/src/assets/home-banner-score.jpg'
import ro3BuildCrest from '../../ro3/src/assets/home/builds.webp'
import { GAME_LOGOS, type SiteCard } from './sites'
import type { CatalogTool } from './toolCatalog'
import { TOOL_ICONS } from './toolIcons'

interface StageBackdrop {
  src?: string
  position?: string
  zoom?: number
  sideFraming?: boolean
}

function resolveStageBackdrop(toolId: string, site?: SiteCard): StageBackdrop {
  switch (toolId) {
    case 'palworld-breeding':
      return { src: site?.banner ?? site?.bg, position: '78% 36%', zoom: 1.06 }
    case 'palworld-stat-simulator':
      return { src: site?.catalogCover?.src ?? site?.bg, position: '52% 28%', zoom: 1.02, sideFraming: true }
    case 'gmzz-build':
      return { src: site?.banner ?? site?.bg, position: '76% 20%', zoom: 1.08 }
    case 'gmzz-score':
      return { src: gmzzScoreBanner, position: '54% 48%', zoom: 1.12 }
    case 'gmzz-league-points':
      return { src: site?.thumb ?? site?.bg, position: '54% 14%', zoom: 1.04, sideFraming: true }
    case 'gmzz-traintrade-station':
      return { src: site?.catalogCover?.src ?? site?.bg, position: '54% 18%', zoom: 1.12, sideFraming: true }
    case 'ro3-builds':
      return { src: site?.bg ?? site?.banner, position: '18% 36%', zoom: 1.06, sideFraming: true }
    default:
      return {
        src: site?.banner ?? site?.catalogCover?.src ?? site?.bg,
        position: site?.bannerPosition ?? site?.catalogCover?.position ?? site?.bgPosition ?? 'center',
      }
  }
}

/**
 * Purpose-specific visual header for each real Tool Library card.
 * Pairs existing in-repo game art with a miniature schematic that conveys what
 * the calculator or planner computes at a glance. Purely visual (aria-hidden);
 * the accessible name and full description live in the sibling copy block.
 */
export function ToolCardVisual({ tool }: { tool: CatalogTool }) {
  const site = tool.site
  const backdrop = resolveStageBackdrop(tool.id, site)
  const gameIcon = site ? (site.icon ?? GAME_LOGOS[site.id]) : undefined
  const FallbackIcon = TOOL_ICONS[tool.id] ?? IconTool
  const backdropStyle = {
    '--stage-pos': backdrop.position ?? 'center',
    '--stage-zoom': backdrop.zoom ?? 1,
  } as CSSProperties

  return (
    <span className="tools-stage" data-tool-visual={tool.id} data-game={tool.gameId ?? 'other'} aria-hidden="true">
      {backdrop.src && (
        <img
          className={`tools-stage-art${backdrop.sideFraming ? ' is-side-framed' : ''}`}
          src={backdrop.src}
          alt=""
          loading="lazy"
          decoding="async"
          style={backdropStyle}
        />
      )}
      <span className="tools-stage-scrim" />
      <span className="tools-stage-scene">
        {renderToolScene(tool.id, gameIcon, FallbackIcon)}
      </span>
    </span>
  )
}

function renderToolScene(
  toolId: string,
  gameIcon: string | undefined,
  FallbackIcon: Icon,
) {
  switch (toolId) {
    case 'palworld-breeding':
      return (
        <span className="ts-breed">
          <span className="ts-breed-row">
            <span className="ts-orb ts-orb--a">A</span>
            <span className="ts-op">+</span>
            <span className="ts-orb ts-orb--b">B</span>
            <span className="ts-arrow" />
            <span className="ts-orb ts-orb--out">
              {gameIcon ? <img src={gameIcon} alt="" /> : '★'}
            </span>
          </span>
          <span className="ts-breed-route">
            <i className="ts-step is-lit" />
            <span className="ts-wire" />
            <i className="ts-step is-lit" />
            <span className="ts-wire" />
            <i className="ts-step is-goal" />
          </span>
        </span>
      )

    case 'palworld-stat-simulator':
      return (
        <span className="ts-stats">
          <span className="ts-stats-head">
            <span className="ts-chip">LV 60</span>
            <span className="ts-chip is-gold">IV 100</span>
            <span className="ts-stars">★★★★</span>
          </span>
          <span className="ts-bars">
            <span className="ts-bar-row">
              <b>HP</b>
              <span className="ts-track"><i className="ts-fill is-hp" /></span>
            </span>
            <span className="ts-bar-row">
              <b>ATK</b>
              <span className="ts-track"><i className="ts-fill is-atk" /></span>
            </span>
            <span className="ts-bar-row">
              <b>DEF</b>
              <span className="ts-track"><i className="ts-fill is-def" /></span>
            </span>
          </span>
        </span>
      )

    case 'gmzz-build':
      return (
        <span className="ts-loadout">
          <span className="ts-sockets">
            <span className="ts-socket is-active"><b>1</b></span>
            <span className="ts-link" />
            <span className="ts-socket is-active"><b>2</b></span>
            <span className="ts-link" />
            <span className="ts-socket"><b>3</b></span>
            <span className="ts-link" />
            <span className="ts-socket is-relic"><b>4</b></span>
          </span>
          <span className="ts-combo-strip">
            <span className="ts-combo-pill">S1</span>
            <span className="ts-combo-sep">›</span>
            <span className="ts-combo-pill">S2</span>
            <span className="ts-combo-sep">›</span>
            <span className="ts-combo-pill is-gold">EX</span>
          </span>
        </span>
      )

    case 'gmzz-score':
      return (
        <span className="ts-rating">
          <span className="ts-rating-top">
            <span className="ts-rating-num">14</span>
            <span className="ts-rating-cap">/ 14</span>
          </span>
          <span className="ts-segments">
            {Array.from({ length: 14 }, (_, index) => (
              <i
                key={index}
                className={
                  index < 10
                    ? 'ts-seg is-done'
                    : index === 10
                      ? 'ts-seg is-mark'
                      : 'ts-seg'
                }
              />
            ))}
          </span>
        </span>
      )

    case 'gmzz-league-points':
      return (
        <span className="ts-ladder">
          <span className="ts-rank-row is-top">
            <b>#1</b>
            <span className="ts-rank-bar"><i style={{ width: '92%' }} /></span>
          </span>
          <span className="ts-rank-row is-top">
            <b>#2</b>
            <span className="ts-rank-bar"><i style={{ width: '78%' }} /></span>
          </span>
          <span className="ts-rank-row is-top">
            <b>#3</b>
            <span className="ts-rank-bar"><i style={{ width: '68%' }} /></span>
          </span>
          <span className="ts-rank-row is-cut">
            <b>#4</b>
            <span className="ts-rank-bar"><i style={{ width: '61%' }} /></span>
          </span>
        </span>
      )

    case 'gmzz-traintrade-station':
      return (
        <span className="ts-rail">
          <span className="ts-rail-line">
            <span className="ts-station is-lit" />
            <span className="ts-rail-span" />
            <span className="ts-station is-lit" />
            <span className="ts-rail-span is-dashed" />
            <span className="ts-station is-target" />
          </span>
          <span className="ts-prob-row">
            <span className="ts-prob-pill is-primary">72%</span>
            <span className="ts-prob-pill">28%</span>
          </span>
        </span>
      )

    case 'ro3-builds':
      return (
        <span className="ts-ro3">
          <span className="ts-ro3-crest">
            <img src={ro3BuildCrest} alt="" loading="lazy" decoding="async" />
          </span>
          <span className="ts-ro3-tree">
            <span className="ts-tree-row">
              <i className="ts-node is-lit" />
              <span className="ts-branch" />
              <i className="ts-node is-lit" />
              <span className="ts-branch" />
              <i className="ts-node is-gold" />
            </span>
            <span className="ts-tree-row is-sub">
              <i className="ts-node is-lit" />
              <span className="ts-branch" />
              <i className="ts-node" />
            </span>
          </span>
        </span>
      )

    default:
      return (
        <span className="ts-fallback">
          <span className="ts-fallback-badge">
            <FallbackIcon stroke={1.8} />
          </span>
        </span>
      )
  }
}
