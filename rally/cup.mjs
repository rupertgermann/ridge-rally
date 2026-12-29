import { courses } from './track.mjs'

const points = [10,6,4,2]
const locations = Object.keys(courses)
const conditions = ['sunrise','storm','sunset','night']
const rotate = (array,first,i) => array[(array.indexOf(first)+i)%array.length]

// Start with the player's selections, then visit the other two regions under
// different skies. The previous finish sets the next starting grid.
export function createCup(course,weather,liveries) {
  const stages = locations.map((_,i) => ({
    course:rotate(locations,course,i), weather:rotate(conditions,weather,i),
  }))
  const standings = liveries.map(({name,paint},id) => ({
    id,name,color:paint,points:0,earned:0,wins:0,time:0,
  }))
  const cup = {
    stages, standings, round:1, grid:[1,2,0,3],
    get current() { return stages[cup.round-1] },
    get next() { return courses[stages[cup.round]?.course]?.name ?? '' },
    score(results) {
      for (const row of standings) {
        const {position,finishTime} = results.find(result => result.id===row.id)
        row.earned = finishTime==null ? 0 : points[position-1]
        row.points += row.earned
        if (row.earned===10) row.wins++
        row.time += finishTime ?? Infinity
      }
      standings.sort((a,b) => b.points-a.points || b.wins-a.wins || a.time-b.time)
      cup.grid = results.map(row => row.id)
    },
  }
  return cup
}
