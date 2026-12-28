// WorkoutList - vertical list of WorkoutCard items.
// Empty / loading / error states are handled by the page (HomePage) so this
// component stays a pure presentational list.

import WorkoutCard from './WorkoutCard.jsx';

export default function WorkoutList({ workouts = [], history = [] }) {
  const details = new Map(history.map((workout) => [workout.id, workout]));
  return (
    <ul className="flex flex-col gap-3">
      {workouts.map((w) => (
        <li key={w.id}>
          <WorkoutCard workout={w} details={details.get(w.id)} />
        </li>
      ))}
    </ul>
  );
}
