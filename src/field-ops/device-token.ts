let deviceToken: string | null = null;

/** Held in memory so the server function middleware can attach it synchronously. */
export function setDeviceToken(token: string | null) {
	deviceToken = token;
}

export function getDeviceToken() {
	return deviceToken;
}
