// A shared circular track lets blocks wrap outside the viewport, never on-screen.
export function createTraffic(width, height, random = Math.random) {
  const size = width < 600 ? 48 : 64;
  const pitch = size + 10;
  const margin = 240;
  const track = width + margin * 2;
  const lanes = Array.from({length:Math.ceil(height / pitch) + 1}, (_, i) => ({
    y:i * pitch - size / 2, speed:(i % 2 ? -1 : 1) * (16 + i % 4 * 3),
  }));
  const blocks = [];
  for (let lane = 0; lane < lanes.length; lane++) {
    if (lane % 5 === 2) continue;
    let x = 10, i = 0;
    while (x + size * 2 + 10 < track) {
      const blockWidth = size * (1 + (i + lane) % 3 * .5);
      if (lane % 5 !== 4 || i % 5 === 0) blocks.push({lane,x,width:blockWidth,height:size,style:(i + lane) % 4,change:null,turn:null,cooldown:random() * 4});
      x += blockWidth + 10;
      if (++i % 7 === 0) x += size * 2;
    }
  }
  const distance = (a, b) => Math.abs(((a - b + track * 1.5) % track) - track / 2);
  const ease = p => p * p * (3 - 2 * p);
  const integral = p => p ** 3 - .5 * p ** 4;
  // Predict both axes of existing crossings, including their direction change.
  const forecast = (block, seconds) => {
    const crossing = block.change ? (1 - block.change.progress) * 2.4 : 0;
    const target = block.change?.target ?? block.lane;
    const to = lanes[target].speed;
    const from = block.turn?.from ?? lanes[block.lane].speed;
    const start = block.turn?.progress ?? 0;
    const turning = block.change || block.turn;
    const u = turning ? Math.min(Math.max(0,seconds - crossing),(1 - start) * 1.2) : 0;
    const travel = from * Math.min(seconds,crossing) + from * u
      + (to - from) * 1.2 * (integral(start + u / 1.2) - integral(start))
      + to * Math.max(0,seconds - crossing - u);
    const progress = block.change ? Math.min(1,block.change.progress + seconds / 2.4) : 0;
    return {x:block.x + travel,y:lanes[block.lane].y + (block.change ? (lanes[target].y - lanes[block.lane].y) * ease(progress) : 0)};
  };
  const canChange = (block, target) => blocks.every(other => {
    if (other === block || ![other.lane,other.change?.target].some(lane => lane === target || lane === block.lane)) return true;
    const candidate = {...block,change:{target,progress:0}};
    for (let t = 0; t <= 4; t += .1) {
      const a = forecast(candidate,t), b = forecast(other,t);
      if (Math.abs(a.y - b.y) < (block.height + other.height) / 2 + 4
        && distance(a.x + block.width / 2,b.x + other.width / 2) < (block.width + other.width) / 2 + 10) return false;
    }
    return true;
  });
  function advance(seconds) {
    for (const block of blocks) {
      block.cooldown = Math.max(0,block.cooldown - seconds);
      let speed = lanes[block.lane].speed;
      if (block.turn) {
        block.turn.progress = Math.min(1, block.turn.progress + seconds / 1.2);
        const p = block.turn.progress;
        speed = block.turn.from + (speed - block.turn.from) * p * p * (3 - 2 * p);
        if (p === 1) block.turn = null;
      }
      block.x = (block.x + speed * seconds + track) % track;
      if (block.change) {
        block.change.progress += seconds / 2.4;
        if (block.change.progress >= 1) {
          block.turn = {from:lanes[block.lane].speed,progress:0};
          block.lane = block.change.target; block.change = null;
        }
      }
    }
    for (const block of blocks) {
        if (block.change || block.turn || block.cooldown || random() >= 1 - Math.exp(-.22 * seconds)) continue;
        const targets = random() < .5 ? [block.lane + 1, block.lane - 1] : [block.lane - 1, block.lane + 1];
        const target = targets.find(lane => lane >= 0 && lane < lanes.length
          && canChange(block, lane));
        if (target !== undefined) { block.change = {target,progress:0}; block.cooldown = 7 + random() * 5; }
    }
  }
  const position = block => {
    const p = block.change?.progress || 0;
    const eased = p * p * (3 - 2 * p);
    return {x:block.x - margin, y:lanes[block.lane].y + (block.change ? (lanes[block.change.target].y - lanes[block.lane].y) * eased : 0)};
  };
  return {blocks,lanes,track,advance,position,canChange};
}

export function mountTraffic(scope) {
  const layer = document.querySelector('.tempo-background');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let model, elements, previous = 0;
  function rebuild() {
    model = createTraffic(innerWidth, innerHeight);
    elements = model.blocks.map(block => {
      const element = document.createElement('span');
      element.className = `tempo-traffic-block tempo-traffic-style-${block.style}`;
      element.style.width = `${block.width}px`;
      element.style.height = `${block.height}px`;
      return element;
    });
    layer.replaceChildren(...elements);
    render();
  }
  function render() {
    model.blocks.forEach((block,i) => {
      const {x,y} = model.position(block);
      elements[i].style.transform = `translate3d(${x}px,${y}px,0)`;
    });
  }
  function tick(now) {
    if (!reduced.matches && !document.hidden) {
      model.advance(previous ? Math.min((now - previous) / 1000, .05) : 0);
      render();
    }
    previous = now;
    scope.frame(tick);
  }
  scope.listen(window,'resize',rebuild);
  scope.listen(reduced,'change',() => { previous = 0; });
  rebuild();
  scope.frame(tick);
}
