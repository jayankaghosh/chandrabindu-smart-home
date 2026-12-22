export type Session = {
  address: string;
  lanBase: string | null;
  token: string;
  hubId: string;
  username: string;
  role: 'admin' | 'user';
};
