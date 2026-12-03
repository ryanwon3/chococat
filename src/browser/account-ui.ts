import { MODE_NAMES } from '../shared/online';
import { accounts, type Account } from './account-api';
import type { RunResultView } from '../shared/saved-solo';
import { UPGRADE_IDS, WORKSHOP, nextRankPrice, type Purchase, type WorkshopView } from '../shared/workshop';

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

export function accountScreens(root: HTMLElement, home: () => void) {
  let pending: { username: string; input: Purchase } | null = null;

  function panel(title: string, markup: string) {
    root.innerHTML = '<section class="menu account-screen"><div class="menu-content account-content">' +
      '<p class="series">Midnight Observatory</p><h1></h1>' + markup +
      '<p class="account-message" aria-live="polite" data-message></p><button class="quiet" data-home>Main Menu</button></div></section>';
    const screen = root.querySelector<HTMLElement>('.account-content')!;
    screen.querySelector('h1')!.textContent = title;
    const back = screen.querySelector<HTMLButtonElement>('[data-home]')!;
    const status = screen.querySelector<HTMLElement>('[data-message]')!;
    back.onclick = home;
    return { screen, back, message: (text: string, alert = false) => {
      if (alert) status.setAttribute('role', 'alert'); else status.removeAttribute('role');
      status.textContent = text;
    } };
  }

  function auth(signup: boolean, confirmed: (user: Account) => void) {
    const title = signup ? 'Sign Up' : 'Sign In';
    const view = panel(title, '<form class="account-form"><label>Username<input name="username" required autocomplete="username"></label>' +
      '<label>Password<input name="password" type="password" required autocomplete="' + (signup ? 'new-password' : 'current-password') +
      '"></label><button class="quiet" type="button" data-peek>Show password</button><button type="submit" class="primary">' + title +
      '</button></form><button class="quiet" data-switch>' + (signup ? 'Use an existing account' : 'Create an account') + '</button>');
    const form = view.screen.querySelector('form')!;
    const username = form.elements.namedItem('username') as HTMLInputElement;
    const password = form.elements.namedItem('password') as HTMLInputElement;
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
    const toggle = form.querySelector<HTMLButtonElement>('[data-peek]')!;
    const alternate = view.screen.querySelector<HTMLButtonElement>('[data-switch]')!;
    toggle.onclick = () => {
      password.type = password.type === 'password' ? 'text' : 'password';
      toggle.textContent = password.type === 'password' ? 'Show password' : 'Hide password';
    };
    alternate.onclick = () => auth(!signup, confirmed);
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = alternate.disabled = view.back.disabled = true;
      view.message(signup ? 'Creating account…' : 'Signing in…');
      try {
        const user = await (signup ? accounts.signup : accounts.login)(username.value, password.value);
        if (view.screen.isConnected) confirmed(user);
      } catch (error) { view.message(errorMessage(error), true); }
      finally { submit.disabled = alternate.disabled = view.back.disabled = false; }
    };
    username.focus();
  }

  function workshop(username: string) {
    const view = panel('Workshop', '<p class="account-balance" data-balance role="status">Loading Workshop…</p><div class="workshop-list"></div>');
    const balance = view.screen.querySelector('[data-balance]')!;
    const list = view.screen.querySelector('.workshop-list')!;
    let buying = false;
    view.back.focus();

    function draw(state: WorkshopView) {
      if (!view.screen.isConnected) return;
      balance.textContent = state.balance + ' Star Charms';
      list.replaceChildren();
      const retry = pending?.username === username ? pending.input : null;
      for (const id of UPGRADE_IDS) {
        const rank = state.ranks[id];
        const price = nextRankPrice(rank);
        const card = document.createElement('article');
        card.className = 'workshop-card';
        const title = document.createElement('h2');
        title.textContent = WORKSHOP[id].name;
        const description = document.createElement('p');
        description.textContent = WORKSHOP[id].benefit;
        const rankLabel = document.createElement('p');
        rankLabel.textContent = 'Rank ' + rank + ' / 3';
        const button = document.createElement('button');
        button.className = 'quiet';
        button.textContent = retry?.upgradeId === id ? 'Retry purchase' :
          price === null ? 'Max Rank' : 'Buy ' + WORKSHOP[id].name + ' · ' + price + ' Charms';
        if (price !== null && !retry) button.setAttribute('aria-label', 'Buy ' + WORKSHOP[id].name);
        button.disabled = retry ? retry.upgradeId !== id : price === null || state.balance < price;
        button.onclick = async () => {
          if (buying) return;
          buying = true;
          pending = { username, input: retry ?? { purchaseId: crypto.randomUUID(), expectedRank: rank, upgradeId: id } };
          let next = state;
          list.querySelectorAll('button').forEach(control => { control.disabled = true; });
          view.back.disabled = true;
          view.message('Saving purchase…');
          try {
            const result = await accounts.buy(pending.input);
            pending = null;
            next = result.workshop;
            if (result.status === 'purchased') view.message('Upgrade purchased. It takes effect in your next Saved Solo run.');
            else view.message(result.status === 'insufficient-charms' ? 'You need more Star Charms.' : 'The rank changed. Review the updated Workshop.');
            next = await accounts.workshop().catch(() => next);
          } catch (error) { view.message(errorMessage(error) + ' Retry to check the same purchase.', true); }
          finally {
            buying = false;
            view.back.disabled = false;
            draw(next);
            view.back.focus();
          }
        };
        card.append(title, description, rankLabel, button);
        list.append(card);
      }
    }
    void accounts.workshop().then(draw).catch(error => {
      balance.textContent = '';
      view.message(errorMessage(error), true);
    });
  }

  function history(open: (result: RunResultView) => void) {
    const view = panel('Run History', '<div class="history-list"></div><button class="quiet" data-more hidden>Load more</button>');
    const list = view.screen.querySelector('.history-list')!;
    const more = view.screen.querySelector<HTMLButtonElement>('[data-more]')!;
    let cursor: string | undefined;
    view.back.focus();
    async function load() {
      more.disabled = true;
      view.message('Loading runs…');
      try {
        const page = await accounts.history(cursor);
        if (!view.screen.isConnected) return;
        view.message(!page.records.length && !list.childElementCount ? 'Your saved runs will appear here.' : '');
        for (const run of page.records) {
          const button = document.createElement('button');
          button.className = 'quiet history-row';
          const title = run.status === 'interrupted' ? 'Interrupted' : {
            victory: 'Victory', defeat: 'Defeat', abandoned: 'Abandoned',
          }[run.summary.outcome];
          const mode = run.status === 'interrupted' ? run.mode : run.summary.online?.mode;
          const result = run.status === 'ready' ? run.summary.online?.result : undefined;
          const outcome = result === 'draw' ? 'Draw' : result === 'defeat' ? 'Team defeated' : title;
          const seconds = run.status === 'ready' ? Math.floor(run.summary.tick / 60) : null;
          const duration = seconds === null ? '' : ' · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
          button.textContent = outcome + (mode ? ' · ' + MODE_NAMES[mode] : '') + ' · ' + new Date(run.finishedAt).toLocaleString() +
            duration + (run.status === 'ready' ? ' · +' + run.award + ' Charms' : '');
          button.onclick = () => open(run);
          list.append(button);
        }
        cursor = page.nextCursor ?? undefined;
        more.hidden = !cursor;
      } catch (error) { view.message(errorMessage(error), true); }
      finally { more.disabled = false; }
    }
    more.onclick = () => { void load(); };
    void load();
  }
  return { auth, workshop, history, notice(title: string, value: string) {
    const view = panel(title, '');
    view.message(value);
    view.back.focus();
    return view.message;
  } };
}
