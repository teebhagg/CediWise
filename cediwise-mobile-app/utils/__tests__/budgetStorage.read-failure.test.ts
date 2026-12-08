import AsyncStorage from '@react-native-async-storage/async-storage';
import { enqueueMutation, loadBudgetQueue, loadBudgetState } from '../budgetStorage';

beforeEach(async () => { await AsyncStorage.clear(); });

test('missing records produce a valid empty budget and queue', async () => {
  expect((await loadBudgetState('a')).transactions).toEqual([]);
  expect((await loadBudgetQueue('a')).items).toEqual([]);
});

test('corrupt budget data is reported rather than treated as empty', async () => {
  await AsyncStorage.setItem('@cediwise_budget_state:a', '{bad');
  await expect(loadBudgetState('a')).rejects.toThrow('Unable to read saved budget state');
});

test('a corrupt queue is not overwritten by a new mutation', async () => {
  const key = '@cediwise_budget_queue:a';
  await AsyncStorage.setItem(key, '{bad');
  await expect(enqueueMutation('a', { id: 'new', userId: 'a', createdAt: '', kind: 'insert_vault_deposit', payload: {} })).rejects.toThrow('Unable to read saved budget queue');
  expect(await AsyncStorage.getItem(key)).toBe('{bad');
});
