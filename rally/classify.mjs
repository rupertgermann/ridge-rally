// Cars still on course have two minutes of race time to reach the finish.
// Keep the original drivers, gate history and physics together. The results
// screen gets an independent snapshot of the instant the player finished.
export function createClassification(game, stepTraffic, step = 1 / 120) {
  const { cars, player, field, race } = game;
  let traffic = field.filter(car => !car.race.finished);
  if (traffic.length) {
    Object.assign(game, structuredClone({
      cars, player, field, race: { laps: race.laps, order: race.order },
    }));
  }
  const visible = new Map(game.cars.map(car => [car.id, car]));
  const order = game.race.order;
  // The official time is interpolated within the last completed physics tick.
  const start = Math.ceil(player.race.finishTime / step - 1e-8);
  const limit = start + Math.round(120 / step);
  let tick = start;
  let rows;

  return function advance(budgetMs = 6) {
    if (rows) return rows;
    const deadline = performance.now() + budgetMs;
    while (traffic.length && tick < limit) {
      stepTraffic(traffic, race, ++tick * step);
      if (traffic.some(car => car.race.finished)) {
        traffic = traffic.filter(car => !car.race.finished);
      }
      if (traffic.length && tick < limit && performance.now() >= deadline) return null;
    }

    rows = race.order.map(({ id, name, color, race: result }, i) => {
      const { finished, finishTime, gap } = result;
      const position = i + 1;
      const car = visible.get(id);
      Object.assign(car.race, { finished, finishTime, position, gap, dnf: !finished });
      order[i] = car;
      return { id, name, color, position, finishTime: finished ? finishTime : null };
    });
    return rows;
  };
}
