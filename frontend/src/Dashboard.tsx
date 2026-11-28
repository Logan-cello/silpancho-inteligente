import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  ChefHat,
  Plus,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "./api";
import { HERO_IMAGE, productImage } from "./media";
import type { Dashboard, Ingredient, OrderLine, Product } from "./types";
import {
  DetailLink,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  SectionTitle,
  Status,
  translatedLocation,
  useFormat,
} from "./ui";

export default function DashboardPage() {
  const { t } = useTranslation();
  const { money, number } = useFormat();
  const summary = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await api.get<Dashboard>("/dashboard")).data,
  });
  const products = useQuery({
    queryKey: ["products"],
    queryFn: async () => (await api.get<Product[]>("/products")).data,
  });
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => (await api.get<OrderLine[]>("/orders")).data,
  });
  const inventory = useQuery({
    queryKey: ["inventory"],
    queryFn: async () => (await api.get<Ingredient[]>("/inventory")).data,
  });
  const metrics = summary.data && [
    {
      label: "sales",
      value: money(summary.data.sales),
      note: "allTime",
      icon: Banknote,
      color: "orange",
    },
    {
      label: "orderCount",
      value: number(summary.data.orders),
      note: "allTime",
      icon: ShoppingBag,
      color: "blue",
    },
    {
      label: "itemsSold",
      value: number(summary.data.items_sold),
      note: "kitchenAndBar",
      icon: ChefHat,
      color: "green",
    },
    {
      label: "stockAlerts",
      value: number(summary.data.low_stock),
      note: "needsAttention",
      icon: AlertTriangle,
      color: "amber",
    },
  ];
  const lowStock = inventory.data?.filter((item) => item.low) ?? [];
  return (
    <>
      <PageHead
        eyebrow={t("today")}
        title={t("greeting")}
        description={t("overviewIntro")}
      >
        <Link className="btn btn-light" to="/operations">
          {t("operationsPage")}
        </Link>
        <Link className="btn btn-primary" to="/orders">
          <Plus size={18} />
          {t("newOrder")}
        </Link>
      </PageHead>
      <section className="hero-banner" aria-hidden="true">
        <img src={HERO_IMAGE} alt="" className="hero-banner-img" />
        <div className="hero-banner-overlay" />
        <div className="hero-banner-copy">
          <span className="hero-pill">{t("menuSubtitle")}</span>
          <strong>{t("earthToTable")}</strong>
          <p>{t("brand")} · Cochabamba</p>
        </div>
      </section>
      {summary.isPending ? (
        <Loading />
      ) : summary.isError ? (
        <ErrorBox error={summary.error} retry={() => summary.refetch()} />
      ) : (
        <div className="metrics-grid">
          {metrics?.map(({ label, value, note, icon: Icon, color }) => (
            <div className="metric" key={label}>
              <div className="metric-top">
                <span>{t(label)}</span>
                <span className={`metric-icon ${color}`}>
                  <Icon size={19} />
                </span>
              </div>
              <strong>{value}</strong>
              <small>{t(note)}</small>
            </div>
          ))}
        </div>
      )}
      <div className="dashboard-columns">
        <section className="panel orders-panel">
          <SectionTitle
            title={t("recentOrders")}
            aside={
              <Link to="/orders">
                <DetailLink>{t("seeAll")}</DetailLink>
              </Link>
            }
          />
          {orders.isPending ? (
            <Loading />
          ) : orders.isError ? (
            <ErrorBox error={orders.error} retry={() => orders.refetch()} />
          ) : !orders.data.length ? (
            <Empty title={t("noOrders")} description={t("noOrdersHint")} />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("order")}</th>
                    <th>{t("product")}</th>
                    <th>{t("location")}</th>
                    <th>{t("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data
                    .slice(-6)
                    .reverse()
                    .map((line) => (
                      <tr key={line.id}>
                        <td>
                          <strong className="order-number">
                            #{String(line.order_id).padStart(3, "0")}
                          </strong>
                        </td>
                        <td>
                          <div className="table-product-cell">
                            <img
                              src={productImage(line.product_id)}
                              alt=""
                              aria-hidden="true"
                              className="table-thumb"
                            />
                            <div>
                              <strong>
                                {t(line.product_id, {
                                  defaultValue: line.name,
                                })}
                              </strong>
                              <small>
                                {line.quantity} × {money(line.price)}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>{translatedLocation(line.location, t)}</td>
                        <td>
                          <Status
                            status={line.cancelled ? "cancelled" : line.status}
                          />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="panel stock-panel">
          <SectionTitle
            title={t("stockWatch")}
            aside={
              <span className="stock-symbol">
                <PackageIcon />
              </span>
            }
          />
          <p className="section-description">{t("stockWatchHint")}</p>
          {inventory.isPending ? (
            <Loading />
          ) : inventory.isError ? (
            <ErrorBox
              error={inventory.error}
              retry={() => inventory.refetch()}
            />
          ) : !lowStock.length ? (
            <Empty title={t("allStockGood")} />
          ) : (
            <div className="stock-list">
              {lowStock.slice(0, 4).map((item) => (
                <div className="stock-item" key={item.id}>
                  <div>
                    <strong>{t(item.id, { defaultValue: item.name })}</strong>
                    <span>
                      {number(item.stock, 1)} {item.unit}{" "}
                      <small>
                        / {number(item.minimum)} {item.unit}
                      </small>
                    </span>
                  </div>
                  <div className="stock-track">
                    <i
                      style={{
                        width: `${Math.min(100, item.minimum ? (item.stock / item.minimum) * 100 : 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <Link to="/inventory" className="stock-link">
            {t("inventory")}
            <ArrowRight size={16} />
          </Link>
        </section>
      </div>
      <section className="panel cost-chart-panel">
        <SectionTitle
          title={t("marginView")}
          aside={
            <Link to="/insights">
              <DetailLink>{t("insights")}</DetailLink>
            </Link>
          }
        />
        <p className="section-description">{t("marginIntro")}</p>
        {products.isPending ? (
          <Loading />
        ) : products.isError ? (
          <ErrorBox error={products.error} retry={() => products.refetch()} />
        ) : (
          <div className="cost-chart-content">
            <div className="chart-container">
              <ResponsiveContainer width="100%" height={215}>
                <BarChart
                  data={products.data.map((product) => ({
                    name: t(product.id, { defaultValue: product.name }),
                    price: product.price,
                    cost: product.cost,
                  }))}
                  barGap={5}
                  margin={{ left: -15, right: 8, top: 10, bottom: 12 }}
                >
                  <CartesianGrid vertical={false} stroke="#eee9e2" />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#797970", fontSize: 10 }}
                    interval={0}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#92928a", fontSize: 11 }}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value))}
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e9e3d9",
                    }}
                  />
                  <Bar
                    dataKey="price"
                    name={t("sellingPrice")}
                    fill="#c36248"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="cost"
                    name={t("recipeCost")}
                    fill="#dfc6a8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
              <div className="chart-legend">
                <span>
                  <i />
                  {t("sellingPrice")}
                </span>
                <span>
                  <i />
                  {t("recipeCost")}
                </span>
              </div>
            </div>
            <div className="insight-callout">
              <Sparkles size={24} />
              <p className="eyebrow">{t("humanControl")}</p>
              <h3>{t("insightsIntro")}</h3>
              <p>{t("baselineIntro")}</p>
              <Link to="/insights">
                {t("insights")}
                <ArrowRight size={17} />
              </Link>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
function PackageIcon() {
  return <AlertTriangle size={18} />;
}
