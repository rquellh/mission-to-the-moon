/**
 * The address of a mission (or memorial) by id, with any `params` after it
 * in the order they are given; one left undefined is left out. Built from
 * the current address so it works under any path the site is served from.
 */
export function missionAddress(
  id: string,
  params: Readonly<Record<string, string | undefined>> = {},
): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('mission', id);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(name, value);
  }
  return url.href;
}
