/* Применяет сохранённую тему до первой отрисовки, чтобы не было вспышки светлого фона. */
(function () {
  try {
    var theme = localStorage.getItem('logcraft.theme.v1');
    if (!theme) {
      var raw = localStorage.getItem('logcraft.settings.v1');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed.theme === 'string') theme = parsed.theme;
      }
    }
    if (theme === 'system') {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    if (theme === 'dark' || theme === 'light' || theme === 'midnight') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  } catch (error) {
    /* localStorage может быть недоступен — останется тема по умолчанию. */
  }
})();
