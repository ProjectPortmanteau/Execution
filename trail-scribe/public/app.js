// Trail Scribe capture page. Plain JS, no build step.
// All page text from the server is set with textContent, never as HTML.
(function () {
  'use strict';

  var TOKEN_KEY = 'trailScribeToken';
  var HOLD_MS = 3000;
  var token = sessionStorage.getItem(TOKEN_KEY) || '';
  var oldest = null;
  var mode = 'trail';

  function $(id) { return document.getElementById(id); }

  function api(method, path, body) {
    var opts = { method: method, headers: { Authorization: 'Bearer ' + token } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch('/api/trail' + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) lock('That token did not work.');
        if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
        return data;
      });
    });
  }

  function lock(message) {
    token = '';
    sessionStorage.removeItem(TOKEN_KEY);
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

  function renderBean(bean) {
    var node = $('bean-tpl').content.firstElementChild.cloneNode(true);
    node.dataset.id = bean.id;
    node.querySelector('.kind').textContent = bean.type + ' / ' + bean.layer;
    node.querySelector('.when').textContent = new Date(bean.createdAt).toLocaleString();
    node.querySelector('.title').textContent = bean.title;
    node.querySelector('.nucleus').textContent = bean.nucleus;
    var tags = (bean.shell && bean.shell.tags) || [];
    node.querySelector('.tags').textContent = tags.length ? '#' + tags.join(' #') : '';
    setState(node, bean);
    return node;
  }

  function setState(node, bean) {
    var crystal = bean.state === 'crystallized';
    node.classList.toggle('crystallized', crystal);
    node.querySelector('.state').textContent = crystal ? 'Ruling, locked' : 'Fluid';
    var hold = node.querySelector('.hold');
    if (crystal) { hold.remove(); return; }
    wireHold(hold, bean.id, node);
  }

  function wireHold(button, id, node) {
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

  function unlock() {
    return api('GET', '/meta').then(function (meta) {
      fillSelect($('type'), meta.types, 'Spark');
      fillSelect($('layer'), meta.layers, 'L1_Vision');
      $('lock').hidden = true;
      $('app').hidden = false;
      return loadTrail(false);
    });
  }

  $('lock-form').addEventListener('submit', function (e) {
    e.preventDefault();
    token = $('token').value.trim();
    $('token').value = '';
    sessionStorage.setItem(TOKEN_KEY, token);
    unlock().catch(function (err) { lock(err.message); });
  });

  $('capture-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = $('utterance').value;
    if (!text.trim()) return;
    var tags = $('tags').value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    var body = { text: text, type: $('type').value, layer: $('layer').value, tags: tags };
    var title = $('title').value.trim();
    if (title) body.title = title;
    $('capture-status').textContent = 'Saving...';
    api('POST', '/utterances', body).then(function (bean) {
      $('utterance').value = '';
      $('title').value = '';
      $('tags').value = '';
      $('capture-status').textContent = 'Captured.';
      if (mode === 'trail') $('trail').insertBefore(renderBean(bean), $('trail').firstChild);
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

  if (token) unlock().catch(function (err) { lock(err.message); });
})();
