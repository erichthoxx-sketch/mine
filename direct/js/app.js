// Директ 2.0.0. На рабочем адресе только чтение с общим входом издательства.
// Из параметров страницы можно выбрать кампанию, режим записи отсутствует.
import { createStore, authErrorText } from '../../js/store.js';
import { startReader } from './read-v2.js';

const store = createStore({
  colls: ['d_snap', 'd_log', 'd_tests', 'd_support', 'w_books', 'w_links',
    'campaigns', 'reports', 'books', 'days', 'sales'],
  localKey: 'authorDirect.v1'
});

function selectCampaign(camps, id, campaignView) {
  const match = camps.find(c => String(c.id) === id);
  if (match) return campaignView(match);
  if (id) return null;
  if (camps.length === 1) return campaignView(camps[0]);
  return null;
}

startReader(store, authErrorText, selectCampaign);
