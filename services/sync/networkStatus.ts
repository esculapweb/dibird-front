import NetInfo, { NetInfoState } from "@react-native-community/netinfo";

const isStateConnected = (state: NetInfoState) =>
  Boolean(state.isConnected && state.isInternetReachable !== false);

let connected = true;
// Whether `connected` reflects a real NetInfo reading yet, rather than the
// optimistic default above.
let known = false;

NetInfo.addEventListener((state) => {
  connected = isStateConnected(state);
  known = true;
});

export const isConnected = () => connected;

let firstState: Promise<void> | null = null;

// Resolves once `connected` comes from a real reading. Until NetInfo's first
// event isConnected() reports true, so the sync passes fired on a cold start
// offline used to send their oldest queued mutation anyway and sit on it until
// the axios timeout (Notion #492). Await this before the isConnected() check.
// A failed fetch keeps the optimistic default — the request itself then finds
// out, exactly as before.
export const waitForNetworkState = (): Promise<void> => {
  if (known) return Promise.resolve();
  firstState ??= NetInfo.fetch().then(
    (state) => {
      // An event may have landed while the fetch was in flight; it is newer.
      if (known) return;
      connected = isStateConnected(state);
      known = true;
    },
    () => undefined,
  );
  return firstState;
};

export const subscribeToReconnect = (callback: () => void) => {
  let wasConnected = connected;

  return NetInfo.addEventListener((state) => {
    const nowConnected = isStateConnected(state);
    if (nowConnected && !wasConnected) {
      callback();
    }
    wasConnected = nowConnected;
  });
};

export const subscribeToConnectionChange = (
  callback: (connected: boolean) => void,
) => NetInfo.addEventListener((state) => callback(isStateConnected(state)));
