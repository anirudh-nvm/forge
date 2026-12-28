/** React Navigation itself, drawn as plain elements: every screen stays mounted, as on a phone, and the last one shows. */
import { createElement, type ComponentProps } from "react";
import {
  BaseNavigationContainer,
  StackRouter,
  createNavigatorFactory,
  useNavigationBuilder,
  useNavigationContainerRef,
  type DefaultNavigatorOptions,
  type EventMapBase,
  type ParamListBase,
  type StackNavigationState,
} from "@react-navigation/core";
import { device } from "./device";

type Props = DefaultNavigatorOptions<ParamListBase, string | undefined, StackNavigationState<ParamListBase>, object, EventMapBase, unknown>;

function Stack(props: Props) {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
  return (
    <NavigationContent>
      {state.routes.map((route, i) =>
        createElement("Screen", { key: route.key, name: route.name, showing: i === state.index }, descriptors[route.key].render())
      )}
    </NavigationContent>
  );
}

export const createNativeStackNavigator = createNavigatorFactory(Stack);

export function NavigationContainer({ ref, ...props }: ComponentProps<typeof BaseNavigationContainer>) {
  const own = useNavigationContainerRef();
  const container = (ref as typeof own | undefined) ?? own;
  device.navigation = container;
  return <BaseNavigationContainer ref={container} {...props} />;
}
