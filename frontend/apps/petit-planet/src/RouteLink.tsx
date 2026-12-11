import type { ComponentPropsWithoutRef } from 'react'
import { onRouteLinkClick, routeHref } from './router'

export function RouteLink({
  to,
  onClick,
  target,
  ...rest
}: Omit<ComponentPropsWithoutRef<'a'>, 'href'> & { to: string }) {
  return (
    <a
      {...rest}
      href={routeHref(to)}
      target={target}
      onClick={onRouteLinkClick(to, onClick, target)}
    />
  )
}
