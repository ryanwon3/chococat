import './styles.css';
import { mountUi } from './browser/ui';

const ui = mountUi(document.querySelector<HTMLElement>('#app')!, {
  onStartSolo: () => ui.showRun(),
});
ui.showTitle();
