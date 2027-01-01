import type { User } from "../types/user.types";

type UserSelectorProps = {
  users: User[];
  value: string;
  disabled?: boolean;
  onChange: (userId: string) => void;
};

export function UserSelector({
  users,
  value,
  disabled = false,
  onChange,
}: UserSelectorProps) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-300">
        Sample user
      </span>
      <select
        className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-4 py-3 text-slate-100 outline-none ring-amber-400/40 focus:ring-2"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
    </label>
  );
}
