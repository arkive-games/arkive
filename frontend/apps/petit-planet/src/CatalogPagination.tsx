import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@gamemap/ui'
import { buildDesktopPageTokens, buildMobilePageWindow, useCompactViewport } from './pagination'

export interface CatalogPaginationProps {
  page: number
  pageCount: number
  rangeStart: number
  rangeEnd: number
  totalCount: number
  onPageChange: (page: number) => void
  isMobile?: boolean
  className?: string
}

export function CatalogPagination({
  page,
  pageCount,
  rangeStart,
  rangeEnd,
  totalCount,
  onPageChange,
  isMobile: isMobileProp,
  className,
}: CatalogPaginationProps) {
  const { t } = useTranslation()
  const detectedMobile = useCompactViewport()
  const isMobile = isMobileProp ?? detectedMobile

  if (pageCount <= 1) return null

  const tokens = isMobile
    ? buildMobilePageWindow(page, pageCount)
    : buildDesktopPageTokens(page, pageCount)

  return (
    <nav
      aria-label={t('pagination.label')}
      data-testid="catalog-pagination"
      className={cn('handbook-pagination', className)}
    >
      <div className="handbook-pagination-controls">
        <button
          type="button"
          disabled={page === 1}
          data-testid="pagination-prev"
          aria-label={t('pagination.previous')}
          title={t('pagination.previous')}
          onClick={() => onPageChange(page - 1)}
          className="handbook-pagination-btn handbook-pagination-nav"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>

        <span className="handbook-pagination-compact min-[390px]:hidden" aria-live="polite">
          {page} / {pageCount}
        </span>

        <div className="hidden items-center justify-center gap-1.5 min-[390px]:flex">
          {tokens.map((token, index) =>
            token === 'ellipsis' ? (
              <span
                key={`ellipsis-${index}`}
                aria-hidden="true"
                className="handbook-pagination-ellipsis"
              >
                …
              </span>
            ) : (
              <button
                key={token}
                type="button"
                data-testid={`pagination-page-${token}`}
                data-active={token === page ? 'true' : undefined}
                aria-current={token === page ? 'page' : undefined}
                aria-label={t('pagination.page', { page: token })}
                onClick={() => onPageChange(token)}
                className="handbook-pagination-btn"
              >
                {token}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          disabled={page === pageCount}
          data-testid="pagination-next"
          aria-label={t('pagination.next')}
          title={t('pagination.next')}
          onClick={() => onPageChange(page + 1)}
          className="handbook-pagination-btn handbook-pagination-nav"
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>

      <p className="handbook-pagination-summary" data-testid="pagination-summary">
        {t('pagination.range', { start: rangeStart, end: rangeEnd, total: totalCount })}
      </p>
    </nav>
  )
}
