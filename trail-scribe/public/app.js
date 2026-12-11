// Trail Scribe capture page. Plain JS, no build step.
// All page text from the server is set with textContent, never as HTML.
(function () {
  'use strict';

  var SESSION_KEY = 'trailScribeSession';
  var HOLD_MS = 3000;
  var token = sessionStorage.getItem(SESSION_KEY) || '';
  var oldest = null;
  var mode = 'trail';
  var responding = null; // { id, kind: 'challenge' | 'supersede', title }

  function $(id) { return document.getElementById(id); }

  function api(method, path, body) {
    var opts = { method: method, headers: {} };
    if (token) opts.headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch('/api/trail' + path, opts).then(function (res) {
      if (res.status === 204) return {};
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401 && path !== '/session') lock('Your session ended. Sign in again.');
        if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
        return data;
      });
    });
  }

  function lock(message) {
    token = '';
    sessionStorage.removeItem(SESSION_KEY);
    $('app').hidden = true;
    $('lock').hidden = false;
    $('lock-error').textContent = message || '';
  }

  function fillSelect(select, values, selected) {
    select.textContent = '';
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      if (v === selected) o.selected = true;
      select.appendChild(o);
    });
  }

  function stateText(bean) {
    var parts = [bean.state === 'crystallized' ? 'Ruling, locked' : 'Fluid'];
    if (bean.superseded) parts.push('replaced');
    if (bean.challengeCount) parts.push(bean.challengeCount + (bean.challengeCount === 1 ? ' challenge' : ' challenges'));
    return parts.join(' · ');
  }

  function renderBean(bean) {
    var node = $('bean-tpl').content.firstElementChild.cloneNode(true);
    node.dataset.id = bean.id;
    node.querySelector('.kind').textContent = bean.type + ' / ' + bean.layer + (bean.origin === 'git' ? ' / commit' : '');
    node.querySelector('.when').textContent = new Date(bean.createdAt).toLocaleString();
    node.querySelector('.title').textContent = bean.title;
    node.querySelector('.nucleus').textContent = bean.nucleus;
    var tags = (bean.shell && bean.shell.tags) || [];
    node.querySelector('.tags').textContent = tags.length ? '#' + tags.join(' #') : '';
    node.querySelector('.via').textContent = bean.via ? 'Linked to a match (' + bean.via.relationshipType + ')' : '';
    node.querySelector('.challenge').addEventListener('click', function () { respond(bean, 'challenge'); });
    node.querySelector('.supersede').addEventListener('click', function () { respond(bean, 'supersede'); });
    setState(node, bean);
    return node;
  }

  function setState(node, bean) {
    var crystal = bean.state === 'crystallized';
    node.classList.toggle('crystallized', crystal);
    node.classList.toggle('superseded', !!bean.superseded);
    node.querySelector('.state').textContent = stateText(bean);
    var hold = node.querySelector('.hold');
    if (!hold) return;
    if (crystal) { hold.remove(); return; }
    if (!hold.dataset.wired) wireHold(hold, bean.id, node);
  }

  function wireHold(button, id, node) {
    button.dataset.wired = '1';
    var fill = document.createElement('span');
    fill.className = 'fill';
    button.appendChild(fill);
    var timer = null;
    function start(e) {
      if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return;
      if (e.type === 'keydown' && e.repeat) return;
      e.preventDefault();
      if (timer) return;
      button.classList.add('holding');
      timer = setTimeout(function () {
        timer = null;
        button.classList.remove('holding');
        button.disabled = true;
        api('POST', '/beans/' + encodeURIComponent(id) + '/crystallize', {})
          .then(function (bean) { setState(node, bean); })
          .catch(function (err) { button.disabled = false; alert(err.message); });
      }, HOLD_MS);
    }
    function cancel() {
      if (timer) { clearTimeout(timer); timer = null; }
      button.classList.remove('holding');
    }
    button.addEventListener('pointerdown', start);
    button.addEventListener('keydown', start);
    ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(function (ev) {
      button.addEventListener(ev, cancel);
    });
  }

  function respond(bean, kind) {
    responding = { id: bean.id, kind: kind };
    $('responding-text').textContent = (kind === 'challenge' ? 'Challenging: ' : 'Replacing: ') + bean.title;
    $('responding').hidden = false;
    $('utterance').focus();
    window.scrollTo(0, 0);
  }

  function stopResponding() {
    responding = null;
    $('responding').hidden = true;
    $('responding-text').textContent = '';
  }

  function showBeans(beans, append) {
    var list = $('trail');
    if (!append) list.textContent = '';
    beans.forEach(function (b) { list.appendChild(renderBean(b)); });
  }

  function loadTrail(append) {
    mode = 'trail';
    var path = '/beans?limit=50' + (append && oldest ? '&before=' + encodeURIComponent(oldest) : '');
    return api('GET', path).then(function (data) {
      showBeans(data.beans, append);
      if (data.beans.length) oldest = data.beans[data.beans.length - 1].createdAt;
      $('more').hidden = data.beans.length < 50;
    });
  }

  function open() {
    return api('GET', '/session').then(function (s) {
      $('who').textContent = 'Signed in as ' + s.author.username;
      return api('GET', '/meta');
    }).then(function (meta) {
      fillSelect($('type'), meta.types, 'Spark');
      fillSelect($('layer'), meta.layers, 'L1_Vision');
      $('lock').hidden = true;
      $('app').hidden = false;
      return loadTrail(false);
    });
  }

  $('lock-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { username: $('username').value.trim(), password: $('password').value };
    $('password').value = '';
    api('POST', '/session', body).then(function (s) {
      token = s.token;
      sessionStorage.setItem(SESSION_KEY, token);
      $('lock-error').textContent = '';
      return open();
    }).catch(function (err) { lock(err.message); });
  });

  $('sign-out').addEventListener('click', function () {
    api('DELETE', '/session').catch(function () {}).then(function () { lock('Signed out.'); });
  });

  $('responding-cancel').addEventListener('click', stopResponding);

  $('capture-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = $('utterance').value;
    if (!text.trim()) return;
    var tags = $('tags').value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    var body = { text: text, type: $('type').value, layer: $('layer').value, tags: tags };
    var title = $('title').value.trim();
    if (title) body.title = title;
    var path = responding
      ? '/beans/' + encodeURIComponent(responding.id) + '/' + responding.kind
      : '/utterances';
    $('capture-status').textContent = 'Saving...';
    api('POST', path, body).then(function (result) {
      var bean = result.bean || result;
      $('utterance').value = '';
      $('title').value = '';
      $('tags').value = '';
      $('capture-status').textContent = responding ? 'Captured and linked.' : 'Captured.';
      var wasResponding = !!responding;
      stopResponding();
      if (mode === 'trail') {
        if (wasResponding) return loadTrail(false);
        $('trail').insertBefore(renderBean(bean), $('trail').firstChild);
      }
      return null;
    }).catch(function (err) { $('capture-status').textContent = err.message; });
  });

  $('search-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('q').value.trim();
    if (!q) return;
    mode = 'search';
    var path = '/search?q=' + encodeURIComponent(q) + ($('crystal-only').checked ? '&crystallized=1' : '');
    api('GET', path).then(function (data) {
      showBeans(data.beans, false);
      $('more').hidden = true;
    }).catch(function (err) { alert(err.message); });
  });

  $('show-all').addEventListener('click', function () {
    $('q').value = '';
    oldest = null;
    loadTrail(false).catch(function (err) { alert(err.message); });
  });

  $('more').addEventListener('click', function () {
    loadTrail(true).catch(function (err) { alert(err.message); });
  });

  if (token) open().catch(function (err) { lock(err.message); });
})();
