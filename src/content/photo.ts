/**
 * The photo helper every story uses, for photos from the NASA Image and
 * Video Library saved under public/media/<mission id>/, each named by its
 * NASA id in lower case.
 */
import type { Photo } from './types.ts';

/** A photo from the NASA Image and Video Library, by its NASA id; the credit is "NASA" unless given. */
type NasaPhoto = (
  nasaId: string,
  width: number,
  height: number,
  alt: string,
  credit?: string,
) => Photo;

/** The photo helper for one mission's story: its photos are saved under public/media/<missionId>/. */
export function photoFrom(missionId: string): NasaPhoto {
  return (nasaId, width, height, alt, credit = 'NASA') => ({
    src: `media/${missionId}/${nasaId.toLowerCase()}.jpg`,
    width,
    height,
    alt,
    credit,
    sourceUrl: `https://images.nasa.gov/details/${nasaId}`,
  });
}
