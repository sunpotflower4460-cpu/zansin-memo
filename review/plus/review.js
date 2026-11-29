const navigation = document.querySelector('.feature-tabs');
const tabs = [...navigation.querySelectorAll('a')];
const panels = tabs.map((tab) => document.querySelector(tab.getAttribute('href')));
navigation.setAttribute('role', 'tablist');

function choose(index, moveFocus = false) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[position].hidden = !selected;
  });
  if (moveFocus) tabs[index].focus();
}

tabs.forEach((tab, index) => {
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', panels[index].id);
  panels[index].setAttribute('role', 'tabpanel');
  panels[index].setAttribute('aria-labelledby', tab.id);
  tab.addEventListener('click', (event) => {
    event.preventDefault();
    choose(index);
  });
  tab.addEventListener('keydown', (event) => {
    const target = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (event.key in target) {
      event.preventDefault();
      choose(target[event.key], true);
    } else if (event.key === ' ') {
      event.preventDefault();
      choose(index);
    }
  });
});

choose(Math.max(0, tabs.findIndex((tab) => tab.getAttribute('href') === location.hash)));
