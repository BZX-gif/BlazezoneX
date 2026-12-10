/* BlazeZoneX — minimal progressive enhancement (password toggles, mobile nav) */
document.documentElement.classList.add('js');

var header = document.querySelector('.site-header');
var toggle = document.querySelector('.nav-toggle');
if (header && toggle) {
  toggle.addEventListener('click', function () {
    var open = header.toggleAttribute('data-nav');
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && header.hasAttribute('data-nav')) {
      header.removeAttribute('data-nav');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });
}

document.addEventListener('click', function (e) {
  var btn = e.target.closest ? e.target.closest('[data-pw]') : null;
  if (!btn) return;
  var input = document.getElementById(btn.getAttribute('data-pw'));
  if (!input) return;
  var revealing = input.type === 'password';
  input.type = revealing ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(revealing));
  btn.textContent = revealing ? 'Hide' : 'Show';
  btn.setAttribute('aria-label', revealing ? 'Hide password' : 'Show password');
});
