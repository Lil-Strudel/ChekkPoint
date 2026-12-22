import { createSignal } from "solid-js";
import { createIdbStore } from "../lib/idb-kv";
import { setDeviceToken } from "./device-token";
import { clearEventPacks } from "./event-pack";
import { clearFieldData } from "./field-db";
import { forgetThisDevice, getThisDeviceGrant } from "./field-device.functions";
import {
	type DeviceGrantInfo,
	FIELD_AUTH_ERRORS,
	hashStationPin,
	type PreparedDevice,
} from "./field-device.shared";

export interface FieldOperator {
	name: string;
	personId: string | null;
}

export interface StoredDevice {
	token: string;
	grant: DeviceGrantInfo;
	preparedAt: string;
	refreshedAt: string;
	operator: FieldOperator | null;
	stationId: string | null;
	/** Set when the server reports the grant revoked; kept so queued writes stay visible. */
	revoked: boolean;
}

export type GrantStatus = "none" | "ok" | "expiring" | "expired" | "revoked";

const store = createIdbStore("chekkpoint-field");
const DEVICE_KEY = "device";
const EXPIRING_SOON_MS = 24 * 60 * 60_000;

const [device, setDevice] = createSignal<StoredDevice | null>(null);
const [deviceLoaded, setDeviceLoaded] = createSignal(false);

export { device, deviceLoaded };

async function persist(next: StoredDevice | null) {
	setDevice(next);
	setDeviceToken(next?.token ?? null);
	if (next) await store.set(DEVICE_KEY, next);
	else await store.delete(DEVICE_KEY);
}

function update(patch: Partial<StoredDevice>) {
	const current = device();
	if (!current) return Promise.resolve();
	return persist({ ...current, ...patch });
}

let loading: Promise<void> | undefined;

export function loadDevice() {
	loading ??= (async () => {
		try {
			const stored = await store.get<StoredDevice>(DEVICE_KEY);
			setDevice(stored ?? null);
			setDeviceToken(stored?.token ?? null);
		} finally {
			setDeviceLoaded(true);
		}
	})();
	return loading;
}

export function grantStatus(
	stored: StoredDevice | null,
	now = Date.now(),
): GrantStatus {
	if (!stored) return "none";
	if (stored.revoked) return "revoked";
	const expiresAt = new Date(stored.grant.expiresAt).getTime();
	if (expiresAt <= now) return "expired";
	if (expiresAt - now < EXPIRING_SOON_MS) return "expiring";
	return "ok";
}

export async function adoptPreparedDevice(prepared: PreparedDevice) {
	const now = new Date().toISOString();
	const onlyStation =
		prepared.grant.stations.length === 1 ? prepared.grant.stations[0].id : null;
	await persist({
		token: prepared.token,
		grant: prepared.grant,
		preparedAt: now,
		refreshedAt: now,
		operator: prepared.grant.person
			? { name: prepared.grant.person.name, personId: prepared.grant.person.id }
			: null,
		stationId: onlyStation,
		revoked: false,
	});
}

/** Picks up station or expiry changes made by the organizer. Offline, keeps what it has. */
export async function refreshDeviceGrant() {
	const current = device();
	if (!current || !navigator.onLine) return;
	try {
		const grant = await getThisDeviceGrant();
		const stationStillAllowed = grant.stations.some(
			(station) => station.id === current.stationId,
		);
		await update({
			grant,
			refreshedAt: new Date().toISOString(),
			revoked: false,
			stationId: stationStillAllowed ? current.stationId : null,
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.includes(FIELD_AUTH_ERRORS.deviceRevoked)) {
			await update({ revoked: true });
		}
	}
}

export function chooseStation(stationId: string) {
	return update({ stationId });
}

export function setOperator(operator: FieldOperator) {
	return update({ operator });
}

/** True when the device has no station PIN, or the PIN matches. Works offline. */
export async function checkStationPin(pin: string) {
	const stationPin = device()?.grant.pin;
	if (!stationPin) return true;
	return (await hashStationPin(stationPin.salt, pin)) === stationPin.hash;
}

/** Removes this device's access. The caller makes sure nothing is waiting to sync. */
export async function forgetDevice() {
	if (navigator.onLine) await forgetThisDevice().catch(() => {});
	await persist(null);
	await Promise.all([clearFieldData(), clearEventPacks()]);
}
