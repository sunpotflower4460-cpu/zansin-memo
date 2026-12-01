import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { durableStorage } from './durableStorage';
import type { StorageLike } from './gardenStorage';

/** アプリの保存先。Web の localStorage は失敗した書込みを残さないので、そのまま使う。 */
export const appStorage: StorageLike = Platform.OS === 'web' ? AsyncStorage : durableStorage(AsyncStorage);
