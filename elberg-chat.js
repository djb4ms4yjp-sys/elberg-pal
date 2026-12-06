(() => {
  'use strict';

  const style = document.createElement('style');
  style.textContent = `
    .message-thread {
      display: flex; flex-direction: column; gap: .75rem; min-height: 7rem;
      max-height: 48vh; overflow-y: auto; margin: .75rem 0; padding: .5rem;
    }
    .message-bubble {
      align-self: flex-start; background: #2a2a2a; padding: .65rem .85rem;
      max-width: 90%; border-radius: .75rem; overflow-wrap: anywhere;
    }
    .message-bubble[data-own=true] { align-self: flex-end; background: #45351f; }
    .message-bubble > div { white-space: pre-wrap; }
    .message-bubble small { display: block; color: #ddd; font-size: .75rem; margin-bottom: .2rem; }
    [data-chat-feedback] { min-height: 1.15em; }
    [data-chat-form] textarea { resize: vertical; }
    [data-chat-box] [hidden] { display: none !important; }
  `;
  document.head.appendChild(style);

  const pageSize = 50;
  const messageTime = new Intl.DateTimeFormat('da-DK', {dateStyle: 'short', timeStyle: 'short'});

  function create({api, root, accountId, otherName}) {
    const thread = root.querySelector('[data-chat-thread]');
    const status = root.querySelector('[data-chat-status]');
    const feedback = root.querySelector('[data-chat-feedback]');
    const form = root.querySelector('[data-chat-form]');
    const input = form.elements.message;
    const send = root.querySelector('[data-chat-send]');
    const older = root.querySelector('[data-chat-older]');
    const refresh = root.querySelector('[data-chat-refresh]');
    let conversation = null;
    let active = false;
    let timer;
    let generation = 0;
    let loading = false;
    let sending = false;
    let initialized = false;
    let hasOlder = false;
    let messages = [];
    let latestLoadedId = 0;

    function setControls() {
      form.hidden = !conversation;
      input.disabled = sending;
      send.disabled = sending || !input.value.trim();
      older.hidden = !hasOlder;
      older.disabled = loading;
      refresh.hidden = !conversation;
      refresh.disabled = loading;
    }

    function render(scroll) {
      const oldTop = thread.scrollTop;
      const oldHeight = thread.scrollHeight;
      thread.replaceChildren();
      for (const message of messages) {
        const mine = message.sender_id === accountId();
        const article = document.createElement('article');
        article.className = 'message-bubble';
        article.dataset.own = String(mine);
        const meta = document.createElement('small');
        const date = new Date(message.created_at);
        meta.textContent = (mine ? 'Dig' : otherName()) + ' · ' + messageTime.format(date);
        const body = document.createElement('div');
        body.textContent = message.body;
        article.append(meta, body);
        thread.appendChild(article);
      }
      if (scroll === 'latest') thread.scrollTop = thread.scrollHeight;
      else if (scroll === 'older') thread.scrollTop = oldTop + thread.scrollHeight - oldHeight;
      else thread.scrollTop = oldTop;
    }

    function fetchRows(clientId) {
      return api.from('client_messages').select('id,sender_id,body,created_at').eq('client_id', clientId);
    }

    async function load(mode = 'refresh') {
      if (!active || !conversation || loading) return;
      const clientId = conversation;
      const request = generation;
      const initial = !initialized;
      const atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 72;
      loading = true;
      if (initial) status.textContent = 'Henter beskeder…';
      setControls();
      try {
        let data;
        if (initial || mode === 'older') {
          let query = fetchRows(clientId);
          if (!initial) query = query.lt('id', messages[0].id);
          const result = await query.order('id', {ascending: false}).limit(pageSize + 1);
          if (request !== generation) return;
          if (result.error) throw result.error;
          hasOlder = result.data.length > pageSize;
          data = result.data.slice(0, pageSize);
          if (initial) latestLoadedId = data[0]?.id ?? 0;
        } else {
          data = [];
          let last = latestLoadedId;
          while (true) {
            const result = await fetchRows(clientId).gt('id', last).order('id').limit(pageSize);
            if (request !== generation) return;
            if (result.error) throw result.error;
            data.push(...result.data);
            last = result.data.at(-1)?.id ?? last;
            if (result.data.length < pageSize) break;
          }
          latestLoadedId = last;
        }
        if (initial || data.length) {
          const merged = new Map(messages.map(message => [message.id, message]));
          for (const message of data) merged.set(message.id, message);
          messages = [...merged.values()].sort((a, b) => a.id - b.id);
          render(initial || (mode !== 'older' && atBottom) ? 'latest' : mode === 'older' ? 'older' : 'keep');
        }
        initialized = true;
        status.textContent = messages.length ? '' : 'Der er endnu ingen beskeder.';
      } catch {
        if (request === generation) status.textContent = 'Beskederne kunne ikke hentes. Prøv at opdatere.';
      } finally {
        if (request === generation) {
          loading = false;
          setControls();
        }
      }
    }

    function setConversation(clientId, emptyMessage = '') {
      if (clientId && conversation === clientId) return;
      ++generation;
      conversation = clientId;
      initialized = false;
      hasOlder = false;
      loading = false;
      sending = false;
      messages = [];
      latestLoadedId = 0;
      input.value = '';
      feedback.textContent = '';
      status.textContent = emptyMessage;
      render('latest');
      setControls();
      if (active && conversation) void load();
    }

    function setActive(value) {
      if (active === value) return;
      active = value;
      clearInterval(timer);
      if (active) {
        void load();
        timer = setInterval(() => {
          if (!document.hidden) void load();
        }, 12000);
      }
    }

    input.addEventListener('input', setControls);
    older.onclick = () => load('older');
    refresh.onclick = () => load();
    form.onsubmit = async event => {
      event.preventDefault();
      const body = input.value.trim();
      if (!conversation || sending || !body || body.length > 2000) return;
      const request = generation;
      const clientId = conversation;
      sending = true;
      setControls();
      feedback.textContent = 'Sender…';
      try {
        const {data, error} = await api.from('client_messages').insert({client_id: clientId, body})
          .select('id,sender_id,body,created_at').single();
        if (request !== generation) return;
        if (error) throw error;
        input.value = '';
        if (!messages.some(message => message.id === data.id)) {
          messages.push(data);
          messages.sort((a, b) => a.id - b.id);
        }
        render('latest');
        feedback.textContent = 'Besked sendt.';
        status.textContent = '';
      } catch {
        if (request === generation) feedback.textContent = 'Beskeden kunne ikke sendes. Din tekst er stadig klar.';
      } finally {
        if (request === generation) {
          sending = false;
          setControls();
          if (active && !form.hidden) input.focus({preventScroll: true});
        }
      }
    };

    setControls();
    return {setConversation, setActive};
  }

  window.elbergChat = {create};
})();
