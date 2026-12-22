interface ProfilePoint {
	distanceKm: number;
	elevationMeters: number;
}

const WIDTH = 600;
const HEIGHT = 120;
const PAD_X = 24;
const PAD_Y = 16;
const ELEVATION_HEADROOM_M = 50;

export const ELEVATION_VIEWBOX = `0 0 ${WIDTH} ${HEIGHT}`;

/** SVG line and area paths for an elevation profile, plus each point's position. */
export function elevationProfilePaths<T extends ProfilePoint>(
	profile: readonly T[],
) {
	if (profile.length === 0) {
		return {
			pathD: "",
			fillPathD: "",
			markers: [] as (T & { x: number; y: number })[],
		};
	}

	const maxDist = Math.max(...profile.map((p) => p.distanceKm), 1);
	const elevations = profile.map((p) => p.elevationMeters);
	const minElev = Math.min(...elevations) - ELEVATION_HEADROOM_M;
	const maxElev = Math.max(...elevations) + ELEVATION_HEADROOM_M;
	const elevRange = maxElev - minElev || 1;

	const markers = profile.map((p) => ({
		...p,
		x: PAD_X + (p.distanceKm / maxDist) * (WIDTH - 2 * PAD_X),
		y:
			HEIGHT -
			PAD_Y -
			((p.elevationMeters - minElev) / elevRange) * (HEIGHT - 2 * PAD_Y),
	}));

	const pathD = markers
		.map((m, i) => `${i === 0 ? "M" : "L"} ${m.x} ${m.y}`)
		.join(" ");
	const first = markers[0];
	const last = markers[markers.length - 1];
	const fillPathD = `${pathD} L ${last.x} ${HEIGHT} L ${first.x} ${HEIGHT} Z`;

	return { pathD, fillPathD, markers };
}
