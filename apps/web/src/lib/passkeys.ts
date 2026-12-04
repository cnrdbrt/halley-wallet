import {
  startAuthentication,
  startRegistration,
  browserSupportsWebAuthn,
} from '@simplewebauthn/browser';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import type { PasskeyOptions, PasskeyResponse } from '@halley/shared';

export { browserSupportsWebAuthn };

export async function registerPasskey(options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> {
  return startRegistration({ optionsJSON: options });
}

export async function authenticatePasskey(options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> {
  return startAuthentication({ optionsJSON: options });
}

/** base64url helpers used by the mock ceremony. */
export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomChallenge(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return b64url(buf);
}

function clientData(type: 'webauthn.create' | 'webauthn.get', challenge: string): string {
  return btoa(JSON.stringify({ type, challenge, origin: location.origin }))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Headless / unsupported browsers in mock mode still exercise the passkey path. */
export function mockRegistrationResponse(options: PasskeyOptions, userHandle: string): PasskeyResponse {
  const challenge = typeof options.challenge === 'string' ? options.challenge : randomChallenge();
  return {
    id: `mock-${userHandle}-${challenge.slice(0, 8)}`,
    rawId: `mock-${userHandle}`,
    type: 'public-key',
    mock: true,
    response: {
      clientDataJSON: clientData('webauthn.create', challenge),
      attestationObject: 'mock',
      transports: ['internal'],
    },
  };
}

export function mockAuthenticationResponse(options: PasskeyOptions): PasskeyResponse {
  const challenge = typeof options.challenge === 'string' ? options.challenge : randomChallenge();
  const allow = Array.isArray(options.allowCredentials) ? options.allowCredentials as { id?: string }[] : [];
  const id = allow[0]?.id ?? `mock-login-${challenge.slice(0, 8)}`;
  return {
    id,
    rawId: id,
    type: 'public-key',
    mock: true,
    response: { clientDataJSON: clientData('webauthn.get', challenge), authenticatorData: 'mock', signature: 'mock', userHandle: null },
  };
}
