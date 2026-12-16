(function (global) {
  'use strict';

  var C = global.StoreConfig || {};
  var USER = C.githubUser || 'H-ZHOWEI';
  var API = C.apiBase || 'https://api.github.com';
  var RAW = C.rawBase || 'https://raw.githubusercontent.com';
  var CONFIG_FILE = C.configFile || 'store.json';
  var CACHE_PREFIX = 'softstores:';

  function now() {
    return Date.now();
  }

  function storage(scope) {
    try {
      return scope === 'local' ? global.localStorage : global.sessionStorage;
    } catch (e) {
      return null;
    }
  }

  function readCache(key, ttlMs, scope) {
    var s = storage(scope);
    if (!s) return null;
    try {
      var raw = s.getItem(key);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (now() - obj.t > ttlMs) {
        s.removeItem(key);
        return null;
      }
      return obj.v;
    } catch (e) {
      return null;
    }
  }

  function writeCache(key, value, scope) {
    var s = storage(scope);
    if (!s) return;
    try {
      s.setItem(key, JSON.stringify({ t: now(), v: value }));
    } catch (e) {
      /* storage full or disabled: ignore */
    }
  }

  function clearCaches() {
    ['session', 'local'].forEach(function (scope) {
      var s = storage(scope);
      if (!s) return;
      try {
        Object.keys(s)
          .filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0; })
          .forEach(function (k) { s.removeItem(k); });
      } catch (e) {
        /* ignore */
      }
    });
  }

  function getToken() {
    try {
      return global.localStorage.getItem(C.tokenStorageKey || 'software-store-github-token') || '';
    } catch (e) {
      return '';
    }
  }

  function setToken(token) {
    try {
      var key = C.tokenStorageKey || 'software-store-github-token';
      if (token) global.localStorage.setItem(key, token);
      else global.localStorage.removeItem(key);
    } catch (e) {
      /* ignore */
    }
  }

  function HttpError(message, status, url) {
    this.name = 'HttpError';
    this.message = message;
    this.status = status || 0;
    this.url = url || '';
  }
  HttpError.prototype = Object.create(Error.prototype);
  HttpError.prototype.constructor = HttpError;

  function fetchJson(url, options) {
    options = options || {};
    var ctrl = new global.AbortController();
    var timer = global.setTimeout(function () { ctrl.abort(); }, options.timeout || 15000);
    var headers = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    var token = options.auth === false ? '' : getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    return global.fetch(url, { headers: headers, signal: ctrl.signal, cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (body) {
          if (!res.ok) {
            var msg = body && body.message ? body.message : ('HTTP ' + res.status);
            throw new HttpError(msg, res.status, url);
          }
          return body;
        });
      })
      .finally(function () { global.clearTimeout(timer); });
  }

  function fetchText(url, options) {
    options = options || {};
    var ctrl = new global.AbortController();
    var timer = global.setTimeout(function () { ctrl.abort(); }, options.timeout || 12000);
    return global.fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new HttpError('HTTP ' + res.status, res.status, url);
        return res.text();
      })
      .finally(function () { global.clearTimeout(timer); });
  }

  function listRepos(options) {
    options = options || {};
    var key = CACHE_PREFIX + 'repos:' + USER;
    if (!options.force) {
      var cached = readCache(key, 5 * 60 * 1000, 'session');
      if (cached) return Promise.resolve(cached);
    }
    var url = API + '/users/' + encodeURIComponent(USER) + '/repos?per_page=100&sort=updated&type=owner';
    return fetchJson(url).then(function (repos) {
      if (!Array.isArray(repos)) throw new Error('仓库列表格式异常');
      writeCache(key, repos, 'session');
      return repos;
    });
  }

  function toPlatformList(value) {
    var arr = Array.isArray(value) ? value : (value ? [value] : []);
    var out = [];
    arr.forEach(function (item) {
      var v = String(item || '').toLowerCase().trim();
      if (!v) return;
      if (['pc', 'windows', 'win', 'desktop', 'computer', '电脑'].indexOf(v) >= 0) {
        if (out.indexOf('pc') < 0) out.push('pc');
      } else if (['mobile', 'android', 'ios', 'phone', 'app', '手机'].indexOf(v) >= 0) {
        if (out.indexOf('mobile') < 0) out.push('mobile');
      }
    });
    return out;
  }

  function normalizeFallback(value) {
    if (!value) return {};
    if (typeof value === 'string') return { pc: value, mobile: value };
    var out = {};
    if (value.pc) out.pc = String(value.pc);
    if (value.mobile) out.mobile = String(value.mobile);
    if (value.windows) out.pc = String(value.windows);
    if (value.android) out.mobile = String(value.android);
    return out;
  }

  function normalizeConfig(raw, repo) {
    if (!raw || typeof raw !== 'object') return null;
    var platforms = toPlatformList(raw.platforms || raw.platform || raw['平台']);
    if (!platforms.length) return null;
    var name = String(raw.name || raw.title || repo.name || '').trim();
    if (!name) return null;
    return {
      key: repo.name,
      repoName: repo.name,
      repoUrl: repo.html_url || ('https://github.com/' + USER + '/' + repo.name),
      branch: repo.default_branch || 'main',
      name: name,
      description: String(raw.description || raw.desc || raw['简介'] || '暂无简介').trim(),
      version: String(raw.version || raw['版本'] || '').trim(),
      releaseDate: String(raw.release_date || raw.pub_date || raw['发布日期'] || '').trim(),
      platforms: platforms,
      category: String(raw.category || raw['分类'] || '其他').trim(),
      icon: String(raw.icon || raw['图标'] || '').trim(),
      color: String(raw.color || raw['颜色'] || '').trim(),
      tags: Array.isArray(raw.tags) ? raw.tags.map(function (t) { return String(t); }) : [],
      asset: String(raw.asset || raw.asset_name || '').trim(),
      fallback: normalizeFallback(raw.fallback || raw.dist || raw['下载地址']),
      homepage: String(raw.homepage || repo.html_url || ('https://github.com/' + USER + '/' + repo.name)),
      updated_at: repo.updated_at || '',
      pushed_at: repo.pushed_at || ''
    };
  }

  function fetchConfig(repo) {
    var branch = repo.default_branch || 'main';
    var url = RAW + '/' + USER + '/' + repo.name + '/' + branch + '/' + CONFIG_FILE + '?t=' + now();
    return fetchText(url).then(function (text) {
      try {
        return normalizeConfig(JSON.parse(text), repo);
      } catch (e) {
        return null;
      }
    }).catch(function () {
      return null;
    });
  }

  function fetchRelease(repoName, options) {
    options = options || {};
    var key = CACHE_PREFIX + 'release:' + USER + ':' + repoName;
    var ttl = (C.releaseCacheMinutes || 30) * 60 * 1000;
    if (!options.force) {
      var cached = readCache(key, ttl, 'local') || readCache(key, ttl, 'session');
      if (cached) return Promise.resolve(cached);
    }
    var url = API + '/repos/' + encodeURIComponent(USER) + '/' + encodeURIComponent(repoName) + '/releases/latest';
    return fetchJson(url).then(function (rel) {
      var out = {
        tag: String(rel.tag_name || ''),
        name: String(rel.name || ''),
        published_at: rel.published_at || '',
        notes: String(rel.body || ''),
        assets: (rel.assets || []).map(function (a) {
          return {
            name: String(a.name || ''),
            url: String(a.browser_download_url || ''),
            size: Number(a.size || 0),
            downloads: Number(a.download_count || 0)
          };
        })
      };
      writeCache(key, out, 'local');
      return out;
    }).catch(function (e) {
      if (e && e.status === 404) {
        var empty = { tag: '', name: '', published_at: '', notes: '', assets: [] };
        writeCache(key, empty, 'session');
        return empty;
      }
      return null;
    });
  }

  // 从软件仓库自带的版本文件读取真实版本号与发布日期。
  // 数据源（按优先级）：version.json.pub_date > latest.json changelog 日期 > dist/ 最后提交时间
  // 版本号：version.json.version > latest.json.version > VERSION 文本文件
  function firstDateIn(text) {
    var m = String(text || '').match(/20\d{2}-\d{1,2}-\d{1,2}/);
    return m ? m[0] : '';
  }

  function fetchMeta(repoName, branch, fallbackDate, options) {
    options = options || {};
    branch = branch || 'main';
    var key = CACHE_PREFIX + 'meta:' + USER + ':' + repoName;
    var ttl = (C.metaCacheMinutes || 30) * 60 * 1000;
    if (!options.force) {
      var cached = readCache(key, ttl, 'local') || readCache(key, ttl, 'session');
      if (cached) return Promise.resolve(cached);
    }
    var stamp = '?t=' + now();
    var base = RAW + '/' + USER + '/' + repoName + '/' + branch + '/';
    function readFile(name) {
      return fetchText(base + name + stamp).catch(function () { return ''; });
    }
    return Promise.all([
      readFile('version.json'),
      readFile('latest.json'),
      readFile('VERSION')
    ]).then(function (files) {
      var version = '';
      var date = '';
      var source = '';
      if (files[0]) {
        try {
          var vj = JSON.parse(files[0]);
          version = String(vj.version || '').trim();
          date = String(vj.pub_date || vj.published_at || vj.date || '').trim();
          if (version || date) source = 'version.json';
        } catch (e) { /* ignore */ }
      }
      if (!date && files[1]) {
        try {
          var lj = JSON.parse(files[1]);
          if (!version) version = String(lj.version || '').trim();
          date = firstDateIn(lj.changelog || lj.pub_date || lj.date || '');
          if (version || date) source = 'latest.json';
        } catch (e) { /* ignore */ }
      }
      if (!version && files[2]) {
        version = String(files[2]).trim().split('\n')[0].trim();
        if (version) source = source || 'VERSION';
      }
      var meta = { version: version, date: date, source: source };
      function save(m) { writeCache(key, m, 'local'); return m; }
      if (date) return save(meta);
      // 配置里已有真实发布日期时直接采用，避免额外的 API 请求（节省访客限流额度）
      if (fallbackDate) {
        meta.date = String(fallbackDate);
        meta.source = source || '配置';
        return save(meta);
      }
      // 都没有时，退回 dist/ 目录最后一次提交时间（真实打包发版日）
      var url = API + '/repos/' + encodeURIComponent(USER) + '/' + encodeURIComponent(repoName) +
        '/commits?path=dist&per_page=1';
      return fetchJson(url).then(function (list) {
        if (Array.isArray(list) && list.length && list[0].commit) {
          meta.date = list[0].commit.committer.date;
          meta.source = source || 'dist 提交';
        }
        return save(meta);
      }).catch(function () { return save(meta); });
    });
  }

  function pickAsset(cfg, release, platform) {
    if (!release || !Array.isArray(release.assets) || !release.assets.length) return null;
    if (cfg.asset) {
      var wanted = cfg.asset.toLowerCase();
      var exact = release.assets.find(function (a) { return a.name.toLowerCase() === wanted; });
      if (exact) return exact;
    }
    var patterns = platform === 'pc'
      ? [/\.exe$/i, /\.msi$/i, /\.zip$/i, /\.7z$/i]
      : [/\.apk$/i, /\.ipa$/i, /\.zip$/i];
    for (var i = 0; i < patterns.length; i++) {
      var hit = release.assets.find(function (a) { return patterns[i].test(a.name); });
      if (hit) return hit;
    }
    return release.assets[0] || null;
  }

  function fallbackUrl(cfg, platform) {
    var f = cfg.fallback || {};
    var path = f[platform] || f.pc || f.mobile;
    if (!path) return null;
    path = String(path);
    if (/^https?:\/\//i.test(path)) return path;
    path = path.replace(/^\.?\//, '');
    return RAW + '/' + USER + '/' + cfg.repoName + '/' + cfg.branch + '/' + path;
  }

  function resolveDownload(cfg, platform, release) {
    var asset = pickAsset(cfg, release, platform);
    if (asset && asset.url) {
      return {
        url: asset.url,
        name: asset.name,
        size: asset.size || 0,
        source: 'GitHub Release',
        // GitHub 官方统计的该安装包下载次数（仅 Release 资产有，dist 直链无此数据）
        downloads: Number(asset.downloads || 0),
        hasStats: true
      };
    }
    var fb = fallbackUrl(cfg, platform);
    if (fb) {
      return {
        url: fb,
        name: fb.split('/').pop(),
        size: 0,
        source: '仓库文件',
        downloads: 0,
        hasStats: false
      };
    }
    return null;
  }

  function mapLimit(list, limit, fn) {
    var out = new Array(list.length);
    var index = 0;
    var size = Math.max(1, Math.min(limit, list.length));
    async function worker() {
      while (index < list.length) {
        var i = index++;
        out[i] = await fn(list[i], i);
      }
    }
    return Promise.all(Array.from({ length: size }, worker)).then(function () { return out; });
  }

  function supports(cfg, platform) {
    return !!cfg && cfg.platforms.indexOf(platform) >= 0;
  }

  function loadCatalog(platform, options) {
    options = options || {};
    if (options.onProgress) options.onProgress({ step: '正在获取仓库列表', done: 0, total: 0 });
    return listRepos({ force: options.force }).then(function (repos) {
      if (options.onProgress) options.onProgress({ step: '正在扫描仓库配置', done: 0, total: repos.length });
      return mapLimit(repos, 8, function (repo) {
        return fetchConfig(repo);
      }).then(function (configs) {
        var all = configs.filter(function (c) { return !!c; });
        var items = all.filter(function (c) { return supports(c, platform); });
        if (options.onProgress) options.onProgress({ step: '正在读取版本信息', done: 0, total: items.length });
        return mapLimit(items, 4, function (item) {
          return Promise.all([
            fetchRelease(item.repoName, { force: options.force }),
            fetchMeta(item.repoName, item.branch, item.releaseDate, { force: options.force })
          ]).then(function (pair) {
            return { release: pair[0] || null, meta: pair[1] || null };
          });
        }).then(function (infos) {
          var result = items.map(function (item, i) {
            var release = infos[i] && infos[i].release;
            var meta = infos[i] && infos[i].meta;
            var relDate = (release && release.published_at) || '';
            var metaDate = (meta && meta.date) || '';
            return {
              item: item,
              release: release,
              download: resolveDownload(item, platform, release),
              version: (release && release.tag) || (meta && meta.version) || item.version || '',
              // 真实日期优先：Release 发布 > 版本文件日期 > dist 提交 > 配置日期 > 仓库时间
              displayUpdated: relDate || metaDate || item.releaseDate || item.pushed_at || item.updated_at,
              dateSource: relDate ? 'Release' : (meta && meta.source) || (item.releaseDate ? '配置' : '仓库')
            };
          }).map(function (entry) {
            return Object.assign({}, entry.item, {
              release: entry.release,
              download: entry.download,
              displayVersion: entry.version,
              displayUpdated: entry.displayUpdated,
              dateSource: entry.dateSource
            });
          });
          return {
            items: result,
            repoCount: repos.length,
            configCount: all.length
          };
        });
      });
    });
  }

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    var n = bytes;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i++;
    }
    return n.toFixed(i >= 2 ? 1 : 0) + ' ' + units[i];
  }

  function formatDownloads(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万次';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + '千次';
    return n + '次';
  }

  function relativeTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diff = Date.now() - d.getTime();
    var min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚更新';
    if (min < 60) return min + ' 分钟前更新';
    var hour = Math.floor(min / 60);
    if (hour < 24) return hour + ' 小时前更新';
    var day = Math.floor(hour / 24);
    if (day < 30) return day + ' 天前更新';
    var month = Math.floor(day / 30);
    if (month < 12) return month + ' 个月前更新';
    return Math.floor(month / 12) + ' 年前更新';
  }

  function colorFrom(text) {
    var palette = ['#4F7CFF', '#7C5CFC', '#00A985', '#F59E0B', '#EF5B5B', '#0EA5E9', '#8B5CF6'];
    var sum = 0;
    String(text || '').split('').forEach(function (ch) { sum += ch.charCodeAt(0); });
    return palette[sum % palette.length];
  }

  global.StoreCore = {
    loadCatalog: loadCatalog,
    listRepos: listRepos,
    fetchConfig: fetchConfig,
    fetchRelease: fetchRelease,
    fetchMeta: fetchMeta,
    resolveDownload: resolveDownload,
    fallbackUrl: fallbackUrl,
    supports: supports,
    getToken: getToken,
    setToken: setToken,
    clearCaches: clearCaches,
    formatSize: formatSize,
    formatDownloads: formatDownloads,
    relativeTime: relativeTime,
    colorFrom: colorFrom,
    githubUser: USER
  };
})(window);
