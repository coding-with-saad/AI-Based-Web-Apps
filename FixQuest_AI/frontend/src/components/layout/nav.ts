import type { LucideIcon } from "lucide-react";
import {
  Bell,
  CalendarCheck2,
  LayoutDashboard,
  MessagesSquare,
  Shield,
  ShieldCheck,
  Stethoscope,
  UserRound,
  WashingMachine,
  Wrench,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  adminOnly?: boolean;
  description: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: "Home",
    items: [
      {
        label: "Dashboard",
        to: "/app",
        icon: LayoutDashboard,
        end: true,
        description: "An overview of your home care workspace.",
      },
      {
        label: "Appliances",
        to: "/app/appliances",
        icon: WashingMachine,
        description: "Your household appliance inventory.",
      },
      {
        label: "Diagnoses",
        to: "/app/diagnoses",
        icon: Stethoscope,
        description: "AI-assisted troubleshooting history.",
      },
      {
        label: "Conversations",
        to: "/app/conversations",
        icon: MessagesSquare,
        description: "AI troubleshooting sessions (latest 10 kept).",
      },
      {
        label: "Maintenance",
        to: "/app/maintenance",
        icon: CalendarCheck2,
        description: "Planned upkeep and due dates.",
      },
      {
        label: "Warranties",
        to: "/app/warranties",
        icon: ShieldCheck,
        description: "Coverage dates and documents.",
      },
      {
        label: "Notifications",
        to: "/app/notifications",
        icon: Bell,
        description: "In-app maintenance and warranty reminders.",
      },
    ],
  },
  {
    label: "Directory",
    items: [
      {
        label: "Technicians",
        to: "/app/technicians",
        icon: Wrench,
        description: "Informational service directory.",
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        label: "Profile",
        to: "/app/profile",
        icon: UserRound,
        description: "Your account details.",
      },
      {
        label: "Admin",
        to: "/app/admin",
        icon: Shield,
        adminOnly: true,
        description: "Protected management area.",
      },
    ],
  },
];

export const pageTitles: Array<{ match: string; title: string }> = [
  { match: "/app/appliances", title: "Appliances" },
  { match: "/app/diagnoses", title: "Diagnoses" },
  { match: "/app/conversations", title: "Conversations" },
  { match: "/app/maintenance", title: "Maintenance" },
  { match: "/app/warranties", title: "Warranties" },
  { match: "/app/notifications", title: "Notifications" },
  { match: "/app/technicians", title: "Technicians" },
  { match: "/app/profile", title: "Profile" },
  { match: "/app/admin", title: "Admin" },
  { match: "/app", title: "Dashboard" },
];
