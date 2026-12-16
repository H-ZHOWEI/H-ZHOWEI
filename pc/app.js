(function () {
  'use strict';

  var Core = window.StoreCore;
  var $ = function (id) { return document.getElementById(id); };

  if (!Core) {
    $('statusText').textContent = '数据脚本加载失败';
    return;
  }

  var state = {
    items: [],
    query: '',
    category: '全部',
    sort: 'updated',
    loading: true,
    error: '',
    repoCount: 0,
    configCount: 0
  };

  var toastTimer = null;

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    globalClear(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function globalClear(t) { if (t) clearTimeout(t); }

  function friendlyError(e) {
    var msg = String((e && e.message) || e || '未知错误');
    if ((e && e.status === 403) || /rate limit/i.test(msg)) {
      return 'GitHub API 访问次数已达上限，请稍后再试；也可以在 Token 设置中填入个人 Token。';
    }
    if (e && e.status === 401) {
      return 'GitHub Token 无效或已过期，请清除后重试。';
    }
    return '同步失败：' + msg;
  }

  function load(force) {
    state.loading = true;
    state.error = '';
    $('statusText').textContent = '正在同步 GitHub…';
    $('refreshBtn').disabled = true;
    render();

    return Core.loadCatalog('pc', {
      force: !!force,
      onProgress: function (p) {
        if (p.step) $('statusText').textContent = p.step + '…';
      }
    }).then(function (data) {
      state.items = data.items || [];
      state.repoCount = data.repoCount || 0;
      state.configCount = data.configCount || 0;
      $('statusText').textContent = '已同步 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }).catch(function (e) {
      state.error = friendlyError(e);
      $('statusText').textContent = '同步失败';
    }).finally(function () {
      state.loading = false;
      $('refreshBtn').disabled = false;
      render();
    });
  }

  function render() {
    renderSummary();
    renderCategories();
    renderGrid();
  }

  function renderSummary() {
    if (state.loading) {
      $('summary').textContent = '正在读取仓库配置…';
      return;
    }
    if (state.error) {
      $('summary').textContent = '未能读取 GitHub 数据';
      return;
    }
    $('summary').textContent = '已扫描 ' + state.repoCount + ' 个 GitHub 仓库，识别到 ' +
      state.configCount + ' 个软件配置，当前电脑软件 ' + state.items.length + ' 个。';
  }

  function renderCategories() {
    var box = $('categoryList');
    box.textContent = '';
    var names = ['全部'];
    state.items.forEach(function (item) {
      if (names.indexOf(item.category) < 0) names.push(item.category);
    });
    if (names.indexOf(state.category) < 0) state.category = '全部';

    names.forEach(function (name) {
      var count = name === '全部' ? state.items.length : state.items.filter(function (i) { return i.category === name; }).length;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'category-btn' + (state.category === name ? ' active' : '');
      var label = document.createElement('span');
      label.textContent = name;
      var num = document.createElement('span');
      num.className = 'category-count';
      num.textContent = String(count);
      btn.appendChild(label);
      btn.appendChild(num);
      btn.addEventListener('click', function () {
        state.category = name;
        renderCategories();
        renderGrid();
      });
      box.appendChild(btn);
    });
  }

  function versionParts(v) {
    return String(v || '').replace(/^v/i, '').split(/[.\-_]/).map(function (p) { return parseInt(p, 10) || 0; });
  }

  function compareVersion(a, b) {
    var x = versionParts(a);
    var y = versionParts(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (x[i] || 0) - (y[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  function filtered() {
    var q = state.query.trim().toLowerCase();
    var list = state.items.filter(function (item) {
      var inCategory = state.category === '全部' || item.category === state.category;
      var haystack = [item.name, item.description, item.category, item.repoName]
        .concat(item.tags || []).join(' ').toLowerCase();
      return inCategory && (!q || haystack.indexOf(q) >= 0);
    });
    list.sort(function (a, b) {
      if (state.sort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (state.sort === 'version') return -compareVersion(a.displayVersion, b.displayVersion);
      // 「最近更新」按卡片实际显示的真实发版日排序，而不是仓库 updated_at
      // displayUpdated 可能是 '2026-12-14' 或 '2026-12-14T09:33:53Z'，Date 都能解析
      var ta = new Date(a.displayUpdated || a.updated_at || 0).getTime();
      var tb = new Date(b.displayUpdated || b.updated_at || 0).getTime();
      if (isNaN(ta)) ta = 0;
      if (isNaN(tb)) tb = 0;
      return tb - ta;
    });
    return list;
  }

  function renderGrid() {
    var grid = $('grid');
    grid.textContent = '';

    if (state.loading) {
      for (var i = 0; i < 6; i++) {
        var sk = document.createElement('div');
        sk.className = 'skeleton';
        sk.innerHTML = '<div class="skeleton-line" style="width:72%;height:18px;margin-bottom:18px"></div>' +
          '<div class="skeleton-line" style="width:100%;height:12px;margin-bottom:10px"></div>' +
          '<div class="skeleton-line" style="width:86%;height:12px;margin-bottom:28px"></div>' +
          '<div class="skeleton-line" style="width:100%;height:36px"></div>';
        grid.appendChild(sk);
      }
      $('resultCount').textContent = '正在同步…';
      return;
    }

    if (state.error) {
      var err = document.createElement('div');
      err.className = 'error-box';
      var h = document.createElement('h3');
      h.textContent = '同步失败';
      var p = document.createElement('p');
      p.textContent = state.error;
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'primary-btn';
      retry.textContent = '重新同步';
      retry.addEventListener('click', function () { load(true); });
      err.appendChild(h);
      err.appendChild(p);
      err.appendChild(retry);
      grid.appendChild(err);
      $('resultCount').textContent = '';
      return;
    }

    var list = filtered();
    $('resultCount').textContent = '共 ' + list.length + ' 个软件' + (state.category === '全部' ? '' : ' · ' + state.category);

    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      var icon = document.createElement('div');
      icon.className = 'empty-icon';
      icon.textContent = '📦';
      var eh = document.createElement('h3');
      eh.textContent = state.items.length ? '没有匹配的软件' : '还没有发现电脑软件';
      var ep = document.createElement('p');
      if (state.items.length) {
        ep.textContent = '试试换个关键词，或切换到其他分类。';
      } else {
        ep.innerHTML = '在任意仓库根目录添加 <span class="code">store.json</span>，把 <span class="code">platforms</span> 写成 <span class="code">["pc"]</span>，刷新后就会自动出现在这里。';
      }
      var link = document.createElement('a');
      link.className = 'btn';
      link.href = '../templates/store-pc.json';
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = '查看电脑软件配置模板';
      empty.appendChild(icon);
      empty.appendChild(eh);
      empty.appendChild(ep);
      if (!state.items.length) empty.appendChild(link);
      grid.appendChild(empty);
      return;
    }

    list.forEach(function (item) { grid.appendChild(createCard(item)); });
  }

  function createCard(item) {
    var card = document.createElement('article');
    card.className = 'card';

    var top = document.createElement('div');
    top.className = 'card-top';
    var icon = document.createElement('div');
    icon.className = 'app-icon';
    icon.style.background = item.color || Core.colorFrom(item.name);
    icon.textContent = item.icon || item.name.slice(0, 1);
    var meta = document.createElement('div');
    meta.className = 'card-meta';
    var h3 = document.createElement('h3');
    h3.textContent = item.name;
    var ver = document.createElement('span');
    ver.className = 'version';
    ver.textContent = item.displayVersion ? '版本 ' + item.displayVersion : '版本未标注';
    meta.appendChild(h3);
    meta.appendChild(ver);
    top.appendChild(icon);
    top.appendChild(meta);

    var desc = document.createElement('p');
    desc.className = 'desc';
    desc.textContent = item.description;

    var tags = document.createElement('div');
    tags.className = 'tags';
    (item.tags || []).slice(0, 3).forEach(function (t) {
      var tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = t;
      tags.appendChild(tag);
    });

    var foot = document.createElement('div');
    foot.className = 'card-foot';
    var line = document.createElement('div');
    line.className = 'meta-line';
    var source = document.createElement('span');
    if (item.download) {
      var parts = [item.download.source];
      if (item.download.size) parts.push(Core.formatSize(item.download.size));
      parts.push(item.download.hasStats
        ? '下载 ' + Core.formatDownloads(item.download.downloads)
        : '暂无统计');
      source.textContent = parts.join(' · ');
    } else {
      source.textContent = '未找到适配电脑的下载包';
    }
    var time = document.createElement('span');
    time.textContent = Core.relativeTime(item.displayUpdated || item.updated_at);
    line.appendChild(source);
    line.appendChild(time);

    var actions = document.createElement('div');
    actions.className = 'actions';
    var down = document.createElement('button');
    down.type = 'button';
    down.className = 'btn btn-primary';
    down.textContent = '下载安装';
    down.disabled = !item.download;
    down.addEventListener('click', function () {
      if (!item.download) {
        toast('该软件暂未提供电脑版下载包');
        return;
      }
      window.open(item.download.url, '_blank', 'noopener,noreferrer');
    });

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn';
    copy.textContent = '复制链接';
    copy.disabled = !item.download;
    copy.addEventListener('click', function () {
      if (!item.download) return;
      copyText(item.download.url).then(function () {
        toast('下载链接已复制');
      }).catch(function () {
        toast('复制失败，请手动复制链接');
      });
    });

    var detail = document.createElement('button');
    detail.type = 'button';
    detail.className = 'btn';
    detail.textContent = '详情';
    detail.addEventListener('click', function () {
      window.open(item.homepage, '_blank', 'noopener,noreferrer');
    });

    actions.appendChild(down);
    actions.appendChild(copy);
    actions.appendChild(detail);
    foot.appendChild(line);
    foot.appendChild(actions);

    card.appendChild(top);
    card.appendChild(desc);
    card.appendChild(tags);
    card.appendChild(foot);
    return card;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        document.body.removeChild(ta);
        reject(e);
      }
    });
  }

  $('searchInput').addEventListener('input', function (e) {
    state.query = e.target.value || '';
    renderGrid();
  });
  $('sortSelect').addEventListener('change', function (e) {
    state.sort = e.target.value;
    renderGrid();
  });
  $('refreshBtn').addEventListener('click', function () { load(true); });

  $('tokenBtn').addEventListener('click', function () {
    $('tokenInput').value = Core.getToken();
    $('tokenPanel').classList.remove('hidden');
    $('tokenInput').focus();
  });
  $('closeTokenBtn').addEventListener('click', function () {
    $('tokenPanel').classList.add('hidden');
  });
  $('tokenPanel').addEventListener('click', function (e) {
    if (e.target === $('tokenPanel')) $('tokenPanel').classList.add('hidden');
  });
  $('saveTokenBtn').addEventListener('click', function () {
    Core.setToken($('tokenInput').value.trim());
    $('tokenPanel').classList.add('hidden');
    toast('Token 已保存到本机');
    load(true);
  });
  $('clearTokenBtn').addEventListener('click', function () {
    Core.setToken('');
    $('tokenInput').value = '';
    toast('Token 已清除');
    load(true);
  });

  load(false);
})();
