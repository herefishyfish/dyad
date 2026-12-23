import { ActivatedRouteSnapshot, DetachedRouteHandle, RouteReuseStrategy } from '@angular/router';

/**
 * Keeps the heavy `/collection` route (`CollectionPageComponent`) alive across
 * route transitions (e.g. Collection <-> Settings / Now Playing / Manage Collection)
 * so WinUI 3 / MasonKit virtualized grids, lists, and scroll state reattach instantly
 * without full native view teardown and recreation.
 */
export class DyadRouteReuseStrategy implements RouteReuseStrategy {
  private readonly storedHandles = new Map<string, DetachedRouteHandle>();

  private getRouteKey(route: ActivatedRouteSnapshot): string | null {
    const path = route.routeConfig?.path ?? '';
    return path === 'collection' ? path : null;
  }

  shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return this.getRouteKey(route) !== null;
  }

  store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    const key = this.getRouteKey(route);
    if (!key) return;
    if (handle) {
      this.storedHandles.set(key, handle);
    } else {
      this.storedHandles.delete(key);
    }
  }

  shouldAttach(route: ActivatedRouteSnapshot): boolean {
    const key = this.getRouteKey(route);
    return key !== null && this.storedHandles.has(key);
  }

  retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    const key = this.getRouteKey(route);
    if (!key) return null;
    return this.storedHandles.get(key) ?? null;
  }

  shouldReuseRoute(future: ActivatedRouteSnapshot, curr: ActivatedRouteSnapshot): boolean {
    return future.routeConfig === curr.routeConfig;
  }
}
