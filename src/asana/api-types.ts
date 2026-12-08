export type AsanaRef = { gid: string };

export type AsanaPage<T> = {
  data: T[];
  next_page: { offset: string } | null;
};

export type AsanaUser = {
  gid: string;
  name?: string | null;
  email?: string | null;
};

export type AsanaWorkspace = {
  gid: string;
  name: string;
};

export type AsanaProjectSummary = {
  gid: string;
  name: string;
  team?: { name?: string | null } | null;
};

export type AsanaProject = {
  gid: string;
  name: string;
  notes?: string | null;
};

export type AsanaSection = {
  gid: string;
  name: string;
};

export type AsanaTag = {
  gid: string;
  name: string;
  color?: string | null;
};

export type AsanaCustomField = {
  name?: string | null;
  resource_subtype?: string | null;
  enum_value?: { name?: string | null } | null;
};

export type AsanaMembership = {
  project?: AsanaRef | null;
  section?: AsanaRef | null;
};

export type AsanaTask = {
  gid: string;
  name: string;
  resource_subtype?: string | null;
  completed?: boolean | null;
  completed_at?: string | null;
  created_at?: string | null;
  created_by?: AsanaUser | null;
  followers?: AsanaUser[] | null;
  start_on?: string | null;
  start_at?: string | null;
  due_on?: string | null;
  due_at?: string | null;
  notes?: string | null;
  html_notes?: string | null;
  assignee?: AsanaUser | null;
  parent?: AsanaRef | null;
  memberships?: AsanaMembership[] | null;
  tags?: AsanaTag[] | null;
  custom_fields?: AsanaCustomField[] | null;
  dependencies?: AsanaRef[] | null;
  num_subtasks?: number | null;
};

export type AsanaStory = {
  resource_subtype?: string | null;
  text?: string | null;
  html_text?: string | null;
  created_at?: string | null;
  created_by?: AsanaUser | null;
};

export type AsanaAttachment = {
  gid: string;
  name?: string | null;
  /** "asana" for files stored in Asana; otherwise a linked service such as "gdrive" or "dropbox". */
  host?: string | null;
  size?: number | null;
  permanent_url?: string | null;
  view_url?: string | null;
};
