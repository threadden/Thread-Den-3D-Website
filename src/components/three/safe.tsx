"use client";
import { Component, type ReactNode } from "react";
/** Catches anything a 3D view throws and hands it to useLive, so the page around it never goes down. */
export class Safe3D extends Component<{ children: ReactNode; onError: (e: unknown) => void }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { this.props.onError(e); }
  render() { return this.state.bad ? null : this.props.children; }
}
