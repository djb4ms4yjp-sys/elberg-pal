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
    [data-chat-box] [hidden], .message-badge[hidden] { display: none !important; }
    .message-badge {
      display: inline-block; vertical-align: middle; border-radius: 999px;
      min-width: 1.15rem; padding: 1px 5px; background: #e6b65e; color: #141414;
      font-size: .68rem; font-weight: 750; line-height: 1.25; text-align: center;
    }
    #portalNav button:has(.message-badge) { position: relative; }
    #portalNav .message-badge { position: absolute; right: 2px; top: 0; }
    .inbox-entry { display: grid; overflow-wrap: anywhere; }
    .inbox-entry small { color: #aaa; }
    .inbox-entry p { margin: .35rem 0; }

  `;
  document.head.appendChild(style);

  const pageSize = 50;
  const messageTime = new Intl.DateTimeFormat('da-DK', {dateStyle: 'short', timeStyle: 'short'});

  function create({api, root, accountId, otherName, onRead, deleteMessage}) {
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
    let lastMarkedRead = 0;
    let markingRead = false;
    let deletingMessage = false;
    const removedMessages = new Set();

    async function acknowledgeVisibleMessages() {
      if (!active || !conversation || document.hidden || markingRead ||
        thread.scrollHeight - thread.scrollTop - thread.clientHeight >= 72) return;
      let incoming;
      const viewer = accountId();
      for (let index = messages.length - 1; index >= 0; index--) {
        if (messages[index].sender_id === viewer) continue;
        incoming = messages[index];
        break;
      }
      if (!incoming || incoming.id <= lastMarkedRead) return;
      const request = generation;
      markingRead = true;
      let saved = false;
      try {
        const {error} = await api.rpc('mark_chat_read', {
          p_client_id: conversation, p_message_id: incoming.id
        });
        if (error || request !== generation) return;
        lastMarkedRead = incoming.id;
        saved = true;
        onRead?.();
      } catch {
        // Retry on a subsequent load or scroll.
      } finally {
        if (request === generation) {
          markingRead = false;
          if (saved) void acknowledgeVisibleMessages();
        }
      }
    }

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
        if(deleteMessage){
          const remove=document.createElement('button');
          remove.type='button';
          remove.className='secondary message-delete';
          remove.textContent='Slet besked';
          remove.disabled=deletingMessage;
          remove.onclick=()=>void removeMessage(message.id);
          article.appendChild(remove);
        }
        thread.appendChild(article);
      }
      if (scroll === 'latest') thread.scrollTop = thread.scrollHeight;
      else if (scroll === 'older') thread.scrollTop = oldTop + thread.scrollHeight - oldHeight;
      else thread.scrollTop = oldTop;
    }

    async function removeMessage(id){
      if(!conversation||deletingMessage||!confirm('Slet beskeden for begge deltagere?'))return;
      const request=generation;
      const clientId=conversation;
      deletingMessage=true;
      render('keep');
      try{
        const {data,error}=await deleteMessage(clientId,id);
        if(request!==generation)return;
        if(error||!data)throw error??Error('Beskeden findes ikke');
        removedMessages.add(id);
        messages=messages.filter(message=>message.id!==id);
        status.textContent=messages.length?'':'Der er endnu ingen beskeder.';
        feedback.textContent='Beskeden er slettet.';
        onRead?.();
      }catch{
        if(request===generation)feedback.textContent='Beskeden kunne ikke slettes. Opdatér samtalen, og prøv igen.';
      }finally{
        if(request===generation){
          deletingMessage=false;
          render('keep');
        }
      }
    }

    async function reconcileMessageDeletes(clientId,request){
      const loaded=messages.map(message=>message.id);
      for(let offset=0;offset<loaded.length;offset+=pageSize){
        const batch=loaded.slice(offset,offset+pageSize);
        const result=await api.from('client_messages').select('id').eq('client_id',clientId).in('id',batch);
        if(request!==generation||result.error)return;
        const remaining=new Set(result.data.map(message=>message.id));
        for(const id of batch)if(!remaining.has(id))removedMessages.add(id);
      }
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
          if (!initial&&messages.length) query = query.lt('id', messages[0].id);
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
        if(!initial&&mode!=='older')await reconcileMessageDeletes(clientId,request);
        if(request!==generation)return;
        if (initial || data.length || messages.some(message=>removedMessages.has(message.id))) {
          const merged = new Map(messages.map(message => [message.id, message]));
          for(const message of data)merged.set(message.id,message);
          messages = [...merged.values()].filter(message=>!removedMessages.has(message.id)).sort((a, b) => a.id - b.id);
          render(initial || (mode !== 'older' && atBottom) ? 'latest' : mode === 'older' ? 'older' : 'keep');
        }
        initialized = true;
        status.textContent = messages.length ? '' : 'Der er endnu ingen beskeder.';
        if (mode!=='older') void acknowledgeVisibleMessages();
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
      lastMarkedRead = 0;
      markingRead = false;
      deletingMessage=false;
      removedMessages.clear();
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

    thread.addEventListener('scroll', acknowledgeVisibleMessages);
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
        void acknowledgeVisibleMessages();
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

  function createInbox({api, onRows, onError}) {
    let timer;
    let generation = 0;
    let running = false;
    let pending = false;
    let currentRequest = null;

    async function refresh() {
      if (!running || document.hidden) return;
      if (currentRequest) {
        pending = true;
        return;
      }
      const request = {};
      const run = generation;
      currentRequest = request;
      try {
        const {data, error} = await api.rpc('get_message_inbox');
        if (run !== generation) return;
        if (error) throw error;
        onRows(data ?? []);
      } catch {
        if (run === generation) onError?.();
      } finally {
        if (currentRequest === request) {
          currentRequest = null;
          if (pending) {
            pending = false;
            void refresh();
          }
        }
      }
    }

    function start() {
      if (running) return;
      ++generation;
      running = true;
      void refresh();
      timer = setInterval(refresh, 12000);
      document.addEventListener('visibilitychange', refresh);
    }

    function stop() {
      ++generation;
      running = false;
      pending = false;
      currentRequest = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    }

    return {start, stop, refresh};
  }

  function showUnread(badge, count) {
    badge.hidden = count < 1;
    badge.textContent = count > 99 ? '99+' : String(count);
    if (count > 0) badge.setAttribute('aria-label', count + ' ulæste beskeder');
    else badge.removeAttribute('aria-label');
  }

  window.elbergChat = {create, createInbox, showUnread};
})();
