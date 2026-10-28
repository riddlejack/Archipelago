// MAX DETAIL (flight28, October 28, 2026). Jack asked that day for the animation's video to be recorded at full view distance with every detail at maximum, however long it takes, since Wyoming's far plants still looked blobby. `?detail=max` draws an island as if
// the GPU were unlimited: every distance, level-of-detail and budget limit the engine and the island keep for a
// visitor's frame time is lifted (each one says so where it is read), the governor is held at tier 0 at full device
// pixels. It is only ever used offline, on the stepped clock of a capture (tools/ship/flight-capture.mjs,
// fallback-capture.mjs --extra '&detail=max'), where a frame may take seconds: never for visitors.
//
// (`?detail=<url>` stays the ground's lab detail window, cdlod.ts; `max` is not a url.)

/** Whether the address asks for max detail. */
export const maxDetail = (q: URLSearchParams | null | undefined): boolean => q?.get('detail') === 'max';
