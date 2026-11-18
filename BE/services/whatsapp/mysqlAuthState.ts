import {
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
  BufferJSON,
  initAuthCreds,
  proto,
} from '@whiskeysockets/baileys';
import { whatsappIdentityRepository } from '../../repositories/whatsappIdentityRepository.js';

export async function clearInstanceAuthState(instanceId: string): Promise<void> {
  await whatsappIdentityRepository.clearAuthState(instanceId);
}

export async function useMySQLAuthState(
  instanceId: string
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const rows = await whatsappIdentityRepository.loadAuthStateRows(instanceId);

  const cache = new Map<string, any>();
  for (const row of rows) {
    try {
      cache.set(row.data_key, JSON.parse(row.data_value, BufferJSON.reviver));
    } catch {}
  }

  const writeData = async (key: string, data: any) => {
    cache.set(key, data);
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await whatsappIdentityRepository.upsertAuthStateEntry(instanceId, key, serialized);
  };

  const removeData = async (key: string) => {
    cache.delete(key);
    await whatsappIdentityRepository.deleteAuthStateEntry(instanceId, key);
  };

  let creds: AuthenticationCreds = cache.get('creds');
  if (!creds) {
    creds = initAuthCreds();
    await writeData('creds', creds);
  }

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
          const data: { [id: string]: SignalDataTypeMap[T] } = {};
          for (const id of ids) {
            const cacheKey = `${type}-${id}`;
            let value = cache.get(cacheKey);
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value!== undefined) {
              data[id] = value;
            }
          }
          return data;
        },
        set: async (data: any) => {
          const tasks: Promise<void>[] = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category] || {})) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              if (value) {
                tasks.push(writeData(key, value));
              } else {
                tasks.push(removeData(key));
              }
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    },
  };
}
